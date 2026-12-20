// Command server serves the Carbon Ledger website and lets an administrator
// update it by uploading a checksum-verified release bundle.
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	health := flag.Bool("healthcheck", false, "probe /health on the local port and exit (used by Docker)")
	flag.Parse()
	cfg := loadConfig()

	if *health {
		client := http.Client{Timeout: 3 * time.Second}
		resp, err := client.Get("http://127.0.0.1:" + cfg.Port + "/health")
		if err != nil || resp.StatusCode != http.StatusOK {
			os.Exit(1)
		}
		return
	}

	store, err := NewStore(cfg.DataDir, cfg.KeepReleases)
	if err != nil {
		log.Fatalf("data dir: %v", err)
	}
	store.CleanStaging()
	if err := store.Init(cfg.SeedDir); err != nil {
		log.Fatalf("init: %v", err)
	}
	if cfg.AdminPassword == "" {
		log.Println("ADMIN_PASSWORD is not set: the admin API is disabled")
	}
	ctx, stopLive := context.WithCancel(context.Background())
	defer stopLive()
	srv := &Server{cfg: cfg, store: store, auth: NewAuth(cfg.AdminPassword, cfg.SessionSecret)}

	if cfg.LiveEnabled {
		srv.live = NewLive(cfg)
		go srv.live.Run(ctx)
	}

	httpServer := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           srv.routes(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       10 * time.Minute, // large uploads on slow links
		WriteTimeout:      10 * time.Minute,
		IdleTimeout:       90 * time.Second,
	}

	go func() {
		log.Printf("serving release %s on %s", store.ActiveID(), httpServer.Addr)
		if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatal(err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop
	stopLive()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = httpServer.Shutdown(shutdownCtx)
	fmt.Println("bye")
}
