package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"sync"
	"time"
)

// ReleaseInfo is stored as release.json beside each release's files.
type ReleaseInfo struct {
	ID       string    `json:"id"`
	Version  string    `json:"version"`
	Commit   string    `json:"commit"`
	Built    string    `json:"built"`
	SHA256   string    `json:"sha256"`
	Size     int64     `json:"size"`
	Uploaded time.Time `json:"uploaded"`
	Source   string    `json:"source"` // "image" (baked in) or "upload"
}

var idPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`)

// Store keeps every release in its own directory and a pointer to the live one.
// Switching releases is a single atomic file rename, so a request never sees a
// half-installed site.
type Store struct {
	dir    string
	keep   int
	mu     sync.RWMutex // guards active
	active string
	opMu   sync.Mutex // serialises install/activate/delete
}

func NewStore(dataDir string, keep int) (*Store, error) {
	s := &Store{dir: dataDir, keep: keep}
	for _, d := range []string{s.releasesDir(), s.stagingDir()} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return nil, err
		}
	}
	return s, nil
}

func (s *Store) releasesDir() string { return filepath.Join(s.dir, "releases") }
func (s *Store) stagingDir() string  { return filepath.Join(s.dir, "staging") }
func (s *Store) activeFile() string  { return filepath.Join(s.dir, "active") }

// Staging returns a fresh empty directory on the same filesystem as the
// releases, so installing it is an atomic rename.
func (s *Store) Staging() (string, error) { return os.MkdirTemp(s.stagingDir(), "incoming-") }

// Init loads the active release, or installs the seed site on first start.
func (s *Store) Init(seedDir string) error {
	if raw, err := os.ReadFile(s.activeFile()); err == nil {
		id := string(trimSpace(raw))
		if _, err := os.Stat(filepath.Join(s.releasesDir(), id, "index.html")); err == nil && idPattern.MatchString(id) {
			s.setActive(id)
			return s.upgradeSeed(seedDir)
		}
	}
	// Nothing usable: pick the newest installed release, else the seed.
	if list, _ := s.List(); len(list) > 0 {
		return s.Activate(list[0].ID)
	}
	if _, err := os.Stat(filepath.Join(seedDir, "index.html")); err != nil {
		return fmt.Errorf("no seed site at %s: %w", seedDir, err)
	}
	staging, err := s.Staging()
	if err != nil {
		return err
	}
	if err := copyTree(seedDir, staging); err != nil {
		return err
	}
	info := readVersionFile(staging)
	info.ID = s.newSeedID()
	info.Source = "image"
	info.Size = treeSize(staging)
	info.Uploaded = time.Now().UTC()
	return s.Install(staging, info)
}

// upgradeSeed makes a NEW image take effect. The site baked into the image is installed on the very
// first start only, so without this a server that was deployed once would keep serving that first site
// forever, whatever image is loaded later. If the live release is itself an image release (nobody has
// deliberately activated an upload) and the image now carries a different build, install it and switch.
// A release that was uploaded or activated by hand is never replaced.
func (s *Store) upgradeSeed(seedDir string) error {
	cur, err := s.Get(s.ActiveID())
	if err != nil || cur.Source != "image" {
		return nil
	}
	if _, err := os.Stat(filepath.Join(seedDir, "index.html")); err != nil {
		return nil // no site in this image: keep what is live
	}
	seed := readVersionFile(seedDir)
	if seed.Built == cur.Built && seed.Commit == cur.Commit && seed.Version == cur.Version {
		return nil // same build: nothing to do
	}
	staging, err := s.Staging()
	if err != nil {
		return err
	}
	if err := copyTree(seedDir, staging); err != nil {
		return err
	}
	info := readVersionFile(staging)
	info.ID = s.newSeedID()
	info.Source = "image"
	info.Size = treeSize(staging)
	info.Uploaded = time.Now().UTC()
	return s.Install(staging, info)
}

// newSeedID is "seed-<UTC time>", with a counter appended if that id is already taken.
func (s *Store) newSeedID() string {
	base := "seed-" + time.Now().UTC().Format("20060102T150405Z")
	id := base
	for n := 2; ; n++ {
		if _, err := os.Stat(filepath.Join(s.releasesDir(), id)); os.IsNotExist(err) {
			return id
		}
		id = fmt.Sprintf("%s-%d", base, n)
	}
}

func (s *Store) setActive(id string) {
	s.mu.Lock()
	s.active = id
	s.mu.Unlock()
}

// ActiveID is the id of the release being served.
func (s *Store) ActiveID() string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.active
}

// ActiveDir is the directory being served right now.
func (s *Store) ActiveDir() string { return filepath.Join(s.releasesDir(), s.ActiveID()) }

func (s *Store) Get(id string) (ReleaseInfo, error) {
	if !idPattern.MatchString(id) {
		return ReleaseInfo{}, os.ErrNotExist
	}
	raw, err := os.ReadFile(filepath.Join(s.releasesDir(), id, "release.json"))
	if err != nil {
		return ReleaseInfo{}, err
	}
	var info ReleaseInfo
	if err := json.Unmarshal(raw, &info); err != nil {
		return ReleaseInfo{}, err
	}
	info.ID = id
	return info, nil
}

// List returns all releases, newest first.
func (s *Store) List() ([]ReleaseInfo, error) {
	entries, err := os.ReadDir(s.releasesDir())
	if err != nil {
		return nil, err
	}
	out := []ReleaseInfo{}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		if info, err := s.Get(e.Name()); err == nil {
			out = append(out, info)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Uploaded.After(out[j].Uploaded) })
	return out, nil
}

// Install moves a fully extracted staging directory into place, makes it the
// live release and prunes old ones.
func (s *Store) Install(staging string, info ReleaseInfo) error {
	s.opMu.Lock()
	defer s.opMu.Unlock()

	if !idPattern.MatchString(info.ID) {
		return errors.New("invalid release id")
	}
	meta, _ := json.MarshalIndent(info, "", "  ")
	if err := os.WriteFile(filepath.Join(staging, "release.json"), append(meta, '\n'), 0o644); err != nil {
		return err
	}
	final := filepath.Join(s.releasesDir(), info.ID)
	if err := os.Rename(staging, final); err != nil {
		return err
	}
	if err := s.activateLocked(info.ID); err != nil {
		return err
	}
	s.pruneLocked()
	return nil
}

func (s *Store) Activate(id string) error {
	s.opMu.Lock()
	defer s.opMu.Unlock()
	return s.activateLocked(id)
}

func (s *Store) activateLocked(id string) error {
	if !idPattern.MatchString(id) {
		return os.ErrNotExist
	}
	if _, err := os.Stat(filepath.Join(s.releasesDir(), id, "index.html")); err != nil {
		return os.ErrNotExist
	}
	tmp := s.activeFile() + ".tmp"
	if err := os.WriteFile(tmp, []byte(id+"\n"), 0o644); err != nil {
		return err
	}
	if err := os.Rename(tmp, s.activeFile()); err != nil {
		return err
	}
	s.setActive(id)
	return nil
}

var ErrActive = errors.New("cannot delete the active release")

func (s *Store) Delete(id string) error {
	s.opMu.Lock()
	defer s.opMu.Unlock()
	if !idPattern.MatchString(id) {
		return os.ErrNotExist
	}
	if id == s.ActiveID() {
		return ErrActive
	}
	dir := filepath.Join(s.releasesDir(), id)
	if _, err := os.Stat(dir); err != nil {
		return os.ErrNotExist
	}
	return os.RemoveAll(dir)
}

func (s *Store) pruneLocked() {
	list, err := s.List()
	if err != nil || len(list) <= s.keep {
		return
	}
	for _, r := range list[s.keep:] {
		if r.ID != s.ActiveID() {
			_ = os.RemoveAll(filepath.Join(s.releasesDir(), r.ID))
		}
	}
}

// CleanStaging removes leftovers from interrupted uploads.
func (s *Store) CleanStaging() {
	entries, _ := os.ReadDir(s.stagingDir())
	for _, e := range entries {
		_ = os.RemoveAll(filepath.Join(s.stagingDir(), e.Name()))
	}
}

// readVersionFile reads the version.json that the web build emits.
func readVersionFile(dir string) ReleaseInfo {
	info := ReleaseInfo{Version: "unknown", Commit: "unknown"}
	raw, err := os.ReadFile(filepath.Join(dir, "version.json"))
	if err != nil {
		return info
	}
	var v struct{ Version, Commit, Built string }
	if json.Unmarshal(raw, &v) == nil {
		if v.Version != "" {
			info.Version = v.Version
		}
		if v.Commit != "" {
			info.Commit = v.Commit
		}
		info.Built = v.Built
	}
	return info
}

func trimSpace(b []byte) []byte {
	for len(b) > 0 && (b[len(b)-1] == '\n' || b[len(b)-1] == '\r' || b[len(b)-1] == ' ') {
		b = b[:len(b)-1]
	}
	return b
}

func copyTree(src, dst string) error {
	return filepath.Walk(src, func(p string, fi os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(src, p)
		target := filepath.Join(dst, rel)
		if fi.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		if !fi.Mode().IsRegular() {
			return nil
		}
		data, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		return os.WriteFile(target, data, 0o644)
	})
}

// treeSize is the total size of the regular files under dir.
func treeSize(dir string) int64 {
	var n int64
	_ = filepath.Walk(dir, func(_ string, fi os.FileInfo, err error) error {
		if err == nil && fi.Mode().IsRegular() {
			n += fi.Size()
		}
		return nil
	})
	return n
}
