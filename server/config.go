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

	// Live data collector (see live.go). No API keys are needed.
	LiveEnabled     bool
	LiveGridMinutes int
	LiveCO2Minutes  int
	LiveNOAABase    string
	LiveGridBase    string
	LiveGridRegion  string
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

		LiveEnabled:     !strings.EqualFold(getenv("LIVE_ENABLED", "true"), "false"),
		LiveGridMinutes: int(getenvInt("LIVE_GRID_MINUTES", 30)),
		LiveCO2Minutes:  int(getenvInt("LIVE_CO2_MINUTES", 360)),
		LiveNOAABase:    strings.TrimRight(getenv("LIVE_NOAA_BASE", "https://gml.noaa.gov/webdata/ccgg/trends/co2"), "/"),
		LiveGridBase:    strings.TrimRight(getenv("LIVE_GRID_BASE", "https://api.carbonintensity.org.uk"), "/"),
		LiveGridRegion:  "Great Britain",
	}
}
