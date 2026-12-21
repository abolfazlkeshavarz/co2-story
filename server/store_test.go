package main

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

// writeSeed makes a minimal site directory that looks like one build of the image.
func writeSeed(t *testing.T, built string) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<title>"+built+"</title>"), 0o644); err != nil {
		t.Fatal(err)
	}
	v := fmt.Sprintf(`{"version":"1.0.0","commit":"abc","built":%q}`, built)
	if err := os.WriteFile(filepath.Join(dir, "version.json"), []byte(v), 0o644); err != nil {
		t.Fatal(err)
	}
	return dir
}

func startStore(t *testing.T, data, seed string) *Store {
	t.Helper()
	s, err := NewStore(data, 5)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Init(seed); err != nil {
		t.Fatal(err)
	}
	return s
}

func servedTitle(t *testing.T, s *Store) string {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(s.ActiveDir(), "index.html"))
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

// A server that was deployed once must show the site of a newer image after the image is replaced.
func TestNewImageReplacesOldImageSite(t *testing.T) {
	data := t.TempDir()
	first := startStore(t, data, writeSeed(t, "2026-12-20"))
	id1 := first.ActiveID()

	second := startStore(t, data, writeSeed(t, "2026-12-21")) // restart with the new image
	if second.ActiveID() == id1 {
		t.Fatal("the new image's site was not installed")
	}
	if got := servedTitle(t, second); got != "<title>2026-12-21</title>" {
		t.Fatalf("serving %q, want the new image's site", got)
	}
}

// Restarting with the same image must not pile up a new release every time.
func TestSameImageKeepsRelease(t *testing.T) {
	data := t.TempDir()
	seed := writeSeed(t, "2026-12-21")
	first := startStore(t, data, seed)
	second := startStore(t, data, seed)
	if first.ActiveID() != second.ActiveID() {
		t.Fatalf("restart changed the release: %s -> %s", first.ActiveID(), second.ActiveID())
	}
	if list, _ := second.List(); len(list) != 1 {
		t.Fatalf("%d releases after a plain restart, want 1", len(list))
	}
}

// A release the admin uploaded or activated by hand is never replaced by a newer image.
func TestUploadedReleaseSurvivesNewImage(t *testing.T) {
	data := t.TempDir()
	first := startStore(t, data, writeSeed(t, "2026-12-20"))

	staging, err := first.Staging()
	if err != nil {
		t.Fatal(err)
	}
	os.WriteFile(filepath.Join(staging, "index.html"), []byte("<title>uploaded</title>"), 0o644)
	if err := first.Install(staging, ReleaseInfo{ID: "uploaded-1", Version: "9.9.9", Commit: "zzz", Source: "upload"}); err != nil {
		t.Fatal(err)
	}

	second := startStore(t, data, writeSeed(t, "2026-12-21"))
	if second.ActiveID() != "uploaded-1" {
		t.Fatalf("active is %s, the uploaded release must stay live", second.ActiveID())
	}
}
