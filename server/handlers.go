package main

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

type Server struct {
	cfg   Config
	store *Store
	auth  *Auth
	live  *Live // nil when LIVE_ENABLED=false
}

func (s *Server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) { fmt.Fprintln(w, "ok") })
	mux.HandleFunc("GET /api/status", s.handleStatus)
	mux.HandleFunc("GET /api/live", s.handleLive)
	mux.HandleFunc("GET /api/live/stream", s.handleLiveStream)
	mux.HandleFunc("POST /api/admin/live/refresh", s.admin(s.handleLiveRefresh))
	mux.HandleFunc("GET /api/admin/session", s.handleSession)
	mux.HandleFunc("POST /api/admin/login", s.handleLogin)
	mux.HandleFunc("POST /api/admin/logout", s.handleLogout)
	mux.HandleFunc("GET /api/admin/releases", s.admin(s.handleList))
	mux.HandleFunc("POST /api/admin/upload", s.admin(s.handleUpload))
	mux.HandleFunc("POST /api/admin/activate", s.admin(s.handleActivate))
	mux.HandleFunc("DELETE /api/admin/releases/{id}", s.admin(s.handleDelete))
	mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
		jsonError(w, http.StatusNotFound, "not_found", "No such endpoint.")
	})
	mux.Handle("/", s.static())
	return securityHeaders(mux)
}

// ----------------------------------------------------------------- helpers

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func jsonError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]string{"error": code, "message": message})
}

func (s *Server) secure(r *http.Request) bool {
	return r.TLS != nil || (s.cfg.TrustProxy && r.Header.Get("X-Forwarded-Proto") == "https")
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		h.Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "+
			"script-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'")
		next.ServeHTTP(w, r)
	})
}

// admin wraps a handler: signed-in session and same-origin for anything that changes state.
func (s *Server) admin(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !s.auth.enabled {
			jsonError(w, http.StatusServiceUnavailable, "admin_disabled", "ADMIN_PASSWORD is not set on the server.")
			return
		}
		if !s.auth.Valid(r) {
			jsonError(w, http.StatusUnauthorized, "unauthorized", "Sign in first.")
			return
		}
		if r.Method != http.MethodGet && !s.sameOrigin(r) {
			jsonError(w, http.StatusForbidden, "cross_site", "Cross-site request refused.")
			return
		}
		next(w, r)
	}
}

// sameOrigin rejects browser requests that were started by another site.
func (s *Server) sameOrigin(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true // non-browser client (curl); the cookie is still required
	}
	u, err := url.Parse(origin)
	if err != nil {
		return false
	}
	host := r.Host
	if s.cfg.TrustProxy {
		if fh := r.Header.Get("X-Forwarded-Host"); fh != "" {
			host = fh
		}
	}
	return strings.EqualFold(u.Host, host)
}

// ---------------------------------------------------------------- public API

func (s *Server) handleStatus(w http.ResponseWriter, _ *http.Request) {
	info, _ := s.store.Get(s.store.ActiveID())
	writeJSON(w, http.StatusOK, map[string]any{"selfHosted": true, "adminEnabled": s.auth.enabled, "release": info})
}

func (s *Server) handleSession(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]bool{"authenticated": s.auth.Valid(r)})
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	if !s.auth.enabled {
		jsonError(w, http.StatusServiceUnavailable, "admin_disabled", "ADMIN_PASSWORD is not set on the server.")
		return
	}
	if !s.sameOrigin(r) {
		jsonError(w, http.StatusForbidden, "cross_site", "Cross-site request refused.")
		return
	}
	ip := clientIP(r, s.cfg.TrustProxy)
	if s.auth.Limited(ip) {
		w.Header().Set("Retry-After", "900")
		jsonError(w, http.StatusTooManyRequests, "rate_limited", "Too many failed attempts.")
		return
	}
	var body struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4<<10)).Decode(&body); err != nil {
		jsonError(w, http.StatusBadRequest, "bad_request", "Expected JSON with a password.")
		return
	}
	if !s.auth.Check(body.Password) {
		s.auth.Fail(ip)
		jsonError(w, http.StatusUnauthorized, "wrong_password", "Wrong password.")
		return
	}
	s.auth.Reset(ip)
	s.auth.Issue(w, s.secure(r))
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	s.auth.Clear(w, s.secure(r))
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// --------------------------------------------------------------- admin API

func (s *Server) handleList(w http.ResponseWriter, _ *http.Request) {
	list, err := s.store.List()
	if err != nil {
		jsonError(w, http.StatusInternalServerError, "io", "Could not list releases.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"active": s.store.ActiveID(), "releases": list})
}

func (s *Server) handleActivate(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4<<10)).Decode(&body); err != nil {
		jsonError(w, http.StatusBadRequest, "bad_request", "Expected JSON with an id.")
		return
	}
	if err := s.store.Activate(body.ID); err != nil {
		jsonError(w, http.StatusNotFound, "not_found", "No such release.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleDelete(w http.ResponseWriter, r *http.Request) {
	switch err := s.store.Delete(r.PathValue("id")); {
	case err == nil:
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	case errors.Is(err, ErrActive):
		jsonError(w, http.StatusConflict, "active", "The live release cannot be deleted; activate another first.")
	case errors.Is(err, os.ErrNotExist):
		jsonError(w, http.StatusNotFound, "not_found", "No such release.")
	default:
		jsonError(w, http.StatusInternalServerError, "io", "Could not delete the release.")
	}
}

var hashPattern = regexp.MustCompile(`(?i)\b[a-f0-9]{64}\b`)

// parseChecksum accepts a bare SHA-256 or a whole `sha256sum` line.
func parseChecksum(text string) string {
	return strings.ToLower(hashPattern.FindString(text))
}

// handleUpload receives the release bundle and its expected checksum,
// recomputes the SHA-256 of the received bytes, and installs the release only
// if the two agree. Nothing is extracted before the checksum has matched.
func (s *Server) handleUpload(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, s.cfg.MaxUploadMB<<20+(1<<20))
	mr, err := r.MultipartReader()
	if err != nil {
		jsonError(w, http.StatusBadRequest, "bad_request", "Expected a multipart form upload.")
		return
	}

	tmp, err := os.CreateTemp(s.store.stagingDir(), "upload-*.tar.gz")
	if err != nil {
		jsonError(w, http.StatusInternalServerError, "io", "Could not create a temporary file.")
		return
	}
	defer os.Remove(tmp.Name())
	defer tmp.Close()

	var expected, actual string
	var size int64
	var gotFile bool
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			status, msg := http.StatusBadRequest, "The upload was interrupted or malformed."
			var tooBig *http.MaxBytesError
			if errors.As(err, &tooBig) {
				status, msg = http.StatusRequestEntityTooLarge, fmt.Sprintf("The file is larger than %d MB.", s.cfg.MaxUploadMB)
			}
			jsonError(w, status, "upload", msg)
			return
		}
		switch part.FormName() {
		case "sha256":
			b, _ := io.ReadAll(io.LimitReader(part, 4<<10))
			expected = parseChecksum(string(b))
		case "bundle":
			gotFile = true
			actual, size, err = hashInto(tmp, part)
			if err != nil {
				status, msg := http.StatusBadRequest, "The upload was interrupted."
				var tooBig *http.MaxBytesError
				if errors.As(err, &tooBig) {
					status, msg = http.StatusRequestEntityTooLarge, fmt.Sprintf("The file is larger than %d MB.", s.cfg.MaxUploadMB)
				}
				jsonError(w, status, "upload", msg)
				return
			}
		}
	}
	if !gotFile || size == 0 {
		jsonError(w, http.StatusBadRequest, "no_file", "No bundle file was uploaded.")
		return
	}
	if expected == "" {
		jsonError(w, http.StatusBadRequest, "checksum_required", "A 64-character SHA-256 checksum is required.")
		return
	}
	if subtle.ConstantTimeCompare([]byte(expected), []byte(actual)) != 1 {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{
			"error": "checksum_mismatch", "message": "The checksum does not match the uploaded file.",
			"expected": expected, "actual": actual,
		})
		return
	}

	// Checksum verified: unpack into staging, validate, then install atomically.
	staging, err := s.store.Staging()
	if err != nil {
		jsonError(w, http.StatusInternalServerError, "io", "Could not create a staging directory.")
		return
	}
	if _, err := tmp.Seek(0, io.SeekStart); err != nil {
		_ = os.RemoveAll(staging)
		jsonError(w, http.StatusInternalServerError, "io", "Could not re-read the upload.")
		return
	}
	if err := extractTarGz(tmp, staging); err != nil {
		_ = os.RemoveAll(staging)
		if errors.Is(err, errBundle) {
			jsonError(w, http.StatusUnprocessableEntity, "invalid_bundle", strings.TrimPrefix(err.Error(), errBundle.Error()+": "))
		} else {
			jsonError(w, http.StatusInternalServerError, "io", "Could not unpack the bundle.")
		}
		return
	}

	info := readVersionFile(staging)
	now := time.Now().UTC()
	info.ID = now.Format("20060102T150405Z") + "-" + actual[:8]
	info.SHA256, info.Size, info.Uploaded, info.Source = actual, size, now, "upload"
	if err := s.store.Install(staging, info); err != nil {
		_ = os.RemoveAll(staging)
		jsonError(w, http.StatusInternalServerError, "io", "Could not install the release.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "release": info})
}

func hashInto(dst io.Writer, src io.Reader) (string, int64, error) {
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(dst, h), src)
	return hex.EncodeToString(h.Sum(nil)), n, err
}

// ----------------------------------------------------------- static website

func (s *Server) static() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		root := s.store.ActiveDir()
		p := r.URL.Path
		switch {
		case strings.Contains(p, "release.json"):
			http.NotFound(w, r) // internal metadata, not part of the site
			return
		case strings.HasPrefix(p, "/assets/"):
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable") // content-hashed filenames
		default:
			w.Header().Set("Cache-Control", "no-cache") // revalidate: a new release must show up at once
		}
		http.FileServer(http.Dir(filepath.Clean(root))).ServeHTTP(w, r)
	})
}
