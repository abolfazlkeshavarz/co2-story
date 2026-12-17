package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type entry struct {
	name, body string
	typ        byte
	link       string
}

func makeBundle(t *testing.T, entries []entry) []byte {
	t.Helper()
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gz)
	for _, e := range entries {
		typ := e.typ
		if typ == 0 {
			typ = tar.TypeReg
		}
		hdr := &tar.Header{Name: e.name, Typeflag: typ, Mode: 0o644, Size: int64(len(e.body)), Linkname: e.link}
		if typ != tar.TypeReg {
			hdr.Size = 0
		}
		if err := tw.WriteHeader(hdr); err != nil {
			t.Fatal(err)
		}
		if typ == tar.TypeReg {
			_, _ = tw.Write([]byte(e.body))
		}
	}
	_ = tw.Close()
	_ = gz.Close()
	return buf.Bytes()
}

func validSite(version string) []entry {
	return []entry{
		{name: "index.html", body: "<html>" + version + "</html>"},
		{name: "assets/app.js", body: "console.log(1)"},
		{name: "version.json", body: `{"version":"` + version + `","commit":"abc123","built":"2026-01-01T00:00:00Z"}`},
	}
}

func sum(b []byte) string { h := sha256.Sum256(b); return hex.EncodeToString(h[:]) }

func TestExtractRejectsUnsafeArchives(t *testing.T) {
	cases := map[string][]entry{
		"path traversal": {{name: "../evil.txt", body: "x"}, {name: "index.html", body: "x"}},
		"absolute path":  {{name: "/etc/passwd", body: "x"}, {name: "index.html", body: "x"}},
		"symlink":        {{name: "index.html", body: "x"}, {name: "link", typ: tar.TypeSymlink, link: "/etc/passwd"}},
		"hardlink":       {{name: "index.html", body: "x"}, {name: "hl", typ: tar.TypeLink, link: "index.html"}},
		"no index":       {{name: "other.html", body: "x"}},
	}
	for name, entries := range cases {
		t.Run(name, func(t *testing.T) {
			dest := t.TempDir()
			err := extractTarGz(bytes.NewReader(makeBundle(t, entries)), dest)
			if err == nil {
				t.Fatal("expected an error")
			}
			if _, statErr := os.Stat(filepath.Join(filepath.Dir(dest), "evil.txt")); statErr == nil {
				t.Fatal("file escaped the destination")
			}
		})
	}
}

func TestExtractAcceptsValidSite(t *testing.T) {
	dest := t.TempDir()
	if err := extractTarGz(bytes.NewReader(makeBundle(t, validSite("1.0.0"))), dest); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dest, "assets", "app.js")); err != nil {
		t.Fatal(err)
	}
}

func TestExtractRejectsNonGzip(t *testing.T) {
	if err := extractTarGz(strings.NewReader("hello"), t.TempDir()); err == nil {
		t.Fatal("expected error")
	}
}

// ------------------------------------------------------------- end to end

func newTestServer(t *testing.T) (*httptest.Server, *Store) {
	t.Helper()
	seed := t.TempDir()
	for _, e := range validSite("seed") {
		p := filepath.Join(seed, e.name)
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		_ = os.WriteFile(p, []byte(e.body), 0o644)
	}
	cfg := Config{DataDir: t.TempDir(), SeedDir: seed, AdminPassword: "pw-test", MaxUploadMB: 5, KeepReleases: 2}
	store, err := NewStore(cfg.DataDir, cfg.KeepReleases)
	if err != nil {
		t.Fatal(err)
	}
	if err := store.Init(seed); err != nil {
		t.Fatal(err)
	}
	srv := &Server{cfg: cfg, store: store, auth: NewAuth(cfg.AdminPassword, "secret")}
	ts := httptest.NewServer(srv.routes())
	t.Cleanup(ts.Close)
	return ts, store
}

func login(t *testing.T, ts *httptest.Server) *http.Client {
	t.Helper()
	jar := &cookieJar{}
	c := &http.Client{Jar: jar}
	res, err := c.Post(ts.URL+"/api/admin/login", "application/json", strings.NewReader(`{"password":"pw-test"}`))
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("login failed: %v %v", err, res)
	}
	return c
}

type cookieJar struct{ cookies []*http.Cookie }

func (j *cookieJar) SetCookies(_ *urlT, cs []*http.Cookie) { j.cookies = append(j.cookies, cs...) }
func (j *cookieJar) Cookies(_ *urlT) []*http.Cookie        { return j.cookies }

func upload(t *testing.T, c *http.Client, ts *httptest.Server, bundle []byte, checksum string) (*http.Response, map[string]any) {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	_ = mw.WriteField("sha256", checksum)
	fw, _ := mw.CreateFormFile("bundle", "site.tar.gz")
	_, _ = fw.Write(bundle)
	_ = mw.Close()
	req, _ := http.NewRequest("POST", ts.URL+"/api/admin/upload", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	res, err := c.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	var out map[string]any
	raw, _ := io.ReadAll(res.Body)
	_ = res.Body.Close()
	_ = json.Unmarshal(raw, &out)
	return res, out
}

func get(t *testing.T, url string) string {
	t.Helper()
	res, err := http.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return string(b)
}

func TestAdminRequiresLogin(t *testing.T) {
	ts, _ := newTestServer(t)
	res, _ := http.Get(ts.URL + "/api/admin/releases")
	if res.StatusCode != 401 {
		t.Fatalf("want 401, got %d", res.StatusCode)
	}
	res, _ = http.Post(ts.URL+"/api/admin/login", "application/json", strings.NewReader(`{"password":"wrong"}`))
	if res.StatusCode != 401 {
		t.Fatalf("want 401 for wrong password, got %d", res.StatusCode)
	}
}

func TestLoginIsRateLimited(t *testing.T) {
	ts, _ := newTestServer(t)
	var last int
	for i := 0; i < maxFails+1; i++ {
		res, _ := http.Post(ts.URL+"/api/admin/login", "application/json", strings.NewReader(`{"password":"nope"}`))
		last = res.StatusCode
	}
	if last != 429 {
		t.Fatalf("want 429 after repeated failures, got %d", last)
	}
}

func TestUploadChecksumFlow(t *testing.T) {
	ts, store := newTestServer(t)
	c := login(t, ts)
	if !strings.Contains(get(t, ts.URL+"/"), "seed") {
		t.Fatal("seed site not served")
	}

	bundle := makeBundle(t, validSite("2.0.0"))

	// wrong checksum: refused, site unchanged
	res, body := upload(t, c, ts, bundle, strings.Repeat("0", 64))
	if res.StatusCode != 422 || body["error"] != "checksum_mismatch" {
		t.Fatalf("want checksum_mismatch, got %d %v", res.StatusCode, body)
	}
	if body["actual"] != sum(bundle) {
		t.Fatal("server reported the wrong actual checksum")
	}
	if !strings.Contains(get(t, ts.URL+"/"), "seed") {
		t.Fatal("a rejected upload changed the site")
	}

	// missing checksum: refused
	if res, _ := upload(t, c, ts, bundle, ""); res.StatusCode != 400 {
		t.Fatalf("want 400 without checksum, got %d", res.StatusCode)
	}

	// correct checksum given as a full sha256sum line: accepted and live at once
	res, body = upload(t, c, ts, bundle, sum(bundle)+"  carbon-ledger-site-2.0.0.tar.gz\n")
	if res.StatusCode != 200 {
		t.Fatalf("want 200, got %d %v", res.StatusCode, body)
	}
	if !strings.Contains(get(t, ts.URL+"/"), "2.0.0") {
		t.Fatal("new release is not being served")
	}
	if strings.Contains(get(t, ts.URL+"/release.json"), "sha256") {
		t.Fatal("internal release.json must not be public")
	}

	// rollback
	list, _ := store.List()
	var seedID string
	for _, r := range list {
		if r.Source == "image" {
			seedID = r.ID
		}
	}
	b, _ := json.Marshal(map[string]string{"id": seedID})
	res2, _ := c.Post(ts.URL+"/api/admin/activate", "application/json", bytes.NewReader(b))
	if res2.StatusCode != 200 || !strings.Contains(get(t, ts.URL+"/"), "seed") {
		t.Fatal("rollback failed")
	}
}

func TestRejectsBadBundleEvenWithMatchingChecksum(t *testing.T) {
	ts, _ := newTestServer(t)
	c := login(t, ts)
	bad := makeBundle(t, []entry{{name: "../x", body: "y"}, {name: "index.html", body: "z"}})
	res, body := upload(t, c, ts, bad, sum(bad))
	if res.StatusCode != 422 || body["error"] != "invalid_bundle" {
		t.Fatalf("want invalid_bundle, got %d %v", res.StatusCode, body)
	}
}

func TestCrossSiteWriteRefused(t *testing.T) {
	ts, _ := newTestServer(t)
	c := login(t, ts)
	req, _ := http.NewRequest("POST", ts.URL+"/api/admin/activate", strings.NewReader(`{"id":"x"}`))
	req.Header.Set("Origin", "https://evil.example")
	res, _ := c.Do(req)
	if res.StatusCode != 403 {
		t.Fatalf("want 403, got %d", res.StatusCode)
	}
}

func TestPruneKeepsActive(t *testing.T) {
	ts, store := newTestServer(t)
	c := login(t, ts)
	for _, v := range []string{"1.1.0", "1.2.0", "1.3.0"} {
		b := makeBundle(t, append(validSite(v), entry{name: "pad-" + v, body: v}))
		if res, body := upload(t, c, ts, b, sum(b)); res.StatusCode != 200 {
			t.Fatalf("%d %v", res.StatusCode, body)
		}
	}
	list, _ := store.List()
	if len(list) != 2 {
		t.Fatalf("want 2 releases kept, got %d", len(list))
	}
	if !strings.Contains(get(t, ts.URL+"/"), "1.3.0") {
		t.Fatal("newest release should be live")
	}
}

func TestParseChecksum(t *testing.T) {
	h := strings.Repeat("ab", 32)
	for _, in := range []string{h, strings.ToUpper(h), h + "  file.tar.gz\n", "  " + h + "  "} {
		if parseChecksum(in) != h {
			t.Fatalf("failed to parse %q", in)
		}
	}
	if parseChecksum("short") != "" {
		t.Fatal("should not parse junk")
	}
}
