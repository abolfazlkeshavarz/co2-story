package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	cookieName = "cl_session"
	sessionTTL = 8 * time.Hour
	maxFails   = 5
	failWindow = 15 * time.Minute
)

type Auth struct {
	password [32]byte
	enabled  bool
	secret   []byte

	mu    sync.Mutex
	fails map[string][]time.Time
}

func NewAuth(password, secret string) *Auth {
	a := &Auth{enabled: password != "", fails: map[string][]time.Time{}}
	a.password = sha256.Sum256([]byte(password))
	if secret == "" || secret == "CHANGE_ME" {
		buf := make([]byte, 32)
		_, _ = rand.Read(buf) // sessions then end on restart; fine for a single admin
		a.secret = buf
	} else {
		a.secret = []byte(secret)
	}
	return a
}

func (a *Auth) sign(expiry string) string {
	m := hmac.New(sha256.New, a.secret)
	m.Write([]byte(expiry))
	return hex.EncodeToString(m.Sum(nil))
}

func (a *Auth) Check(password string) bool {
	h := sha256.Sum256([]byte(password))
	return a.enabled && subtle.ConstantTimeCompare(h[:], a.password[:]) == 1
}

func (a *Auth) Issue(w http.ResponseWriter, secure bool) {
	expiry := strconv.FormatInt(time.Now().Add(sessionTTL).Unix(), 10)
	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: expiry + "." + a.sign(expiry), Path: "/",
		MaxAge: int(sessionTTL.Seconds()), HttpOnly: true, Secure: secure, SameSite: http.SameSiteStrictMode,
	})
}

func (a *Auth) Clear(w http.ResponseWriter, secure bool) {
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: "", Path: "/", MaxAge: -1, HttpOnly: true, Secure: secure, SameSite: http.SameSiteStrictMode})
}

func (a *Auth) Valid(r *http.Request) bool {
	if !a.enabled {
		return false
	}
	c, err := r.Cookie(cookieName)
	if err != nil {
		return false
	}
	expiry, sig, ok := strings.Cut(c.Value, ".")
	if !ok {
		return false
	}
	exp, err := strconv.ParseInt(expiry, 10, 64)
	if err != nil || time.Now().Unix() > exp {
		return false
	}
	return hmac.Equal([]byte(sig), []byte(a.sign(expiry)))
}

// Limited reports whether this client has used up its failed-login budget.
func (a *Auth) Limited(ip string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	cutoff := time.Now().Add(-failWindow)
	kept := a.fails[ip][:0]
	for _, t := range a.fails[ip] {
		if t.After(cutoff) {
			kept = append(kept, t)
		}
	}
	a.fails[ip] = kept
	if len(kept) == 0 {
		delete(a.fails, ip)
	}
	return len(kept) >= maxFails
}

func (a *Auth) Fail(ip string) {
	a.mu.Lock()
	a.fails[ip] = append(a.fails[ip], time.Now())
	a.mu.Unlock()
}

func (a *Auth) Reset(ip string) {
	a.mu.Lock()
	delete(a.fails, ip)
	a.mu.Unlock()
}

// clientIP returns the caller's address. X-Forwarded-For is trusted only when
// the operator says the server sits behind the loopback reverse proxy.
func clientIP(r *http.Request, trustProxy bool) string {
	if trustProxy {
		if xr := strings.TrimSpace(r.Header.Get("X-Real-IP")); xr != "" {
			return xr
		}
		if xf := r.Header.Get("X-Forwarded-For"); xf != "" {
			first, _, _ := strings.Cut(xf, ",")
			return strings.TrimSpace(first)
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
