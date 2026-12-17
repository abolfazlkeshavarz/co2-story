package main

import (
	"os"
	"strconv"
	"strings"
)

// Config is read once from the environment (see .env.prod.example).
type Config struct {
	Port          string
	DataDir       string // releases + state live here (a Docker volume in production)
	SeedDir       string // the site baked into the image; installed on first start
	AdminPassword string // empty disables the admin API
	SessionSecret string // empty: random per process (sessions end on restart)
	TrustProxy    bool   // believe X-Forwarded-* (only safe behind the loopback nginx)
	MaxUploadMB   int64
	KeepReleases  int
}

func getenv(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

func getenvInt(key string, def int64) int64 {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		if n, err := strconv.ParseInt(v, 10, 64); err == nil && n > 0 {
			return n
		}
	}
	return def
}

func loadConfig() Config {
	return Config{
		Port:          getenv("PORT", "8080"),
		DataDir:       getenv("DATA_DIR", "./data"),
		SeedDir:       getenv("SEED_DIR", "./site"),
		AdminPassword: os.Getenv("ADMIN_PASSWORD"),
		SessionSecret: os.Getenv("SESSION_SECRET"),
		TrustProxy:    strings.EqualFold(getenv("TRUST_PROXY", "false"), "true"),
		MaxUploadMB:   getenvInt("MAX_UPLOAD_MB", 100),
		KeepReleases:  int(getenvInt("KEEP_RELEASES", 5)),
	}
}
