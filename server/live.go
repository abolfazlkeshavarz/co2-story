package main

// Live data collector.
//
// Two public, key-free sources are polled on a schedule and kept in one JSON
// file inside the data volume (so a restart keeps the history):
//
//   - NOAA GML: atmospheric CO2 measured at Mauna Loa (daily and monthly).
//   - UK Carbon Intensity API: grams of CO2 per kWh of electricity in Great
//     Britain, in half-hour steps, with a forecast.
//
// The static GitHub Pages site cannot do any of this: it has no process that
// runs between visits, no place to keep the history and no way to push a
// change to an open page. Browsers read /api/live and subscribe to
// /api/live/stream (server-sent events) to be told when new data arrive.

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const gridKeepDays = 14

type MonthlyPoint struct {
	D     string  `json:"d"`     // "2026-11"
	Avg   float64 `json:"avg"`   // monthly mean, ppm
	Trend float64 `json:"trend"` // seasonally corrected, ppm
}

type DailyPoint struct {
	D   string  `json:"d"` // "2026-12-19"
	PPM float64 `json:"ppm"`
}

type CO2Data struct {
	Source  string         `json:"source"`
	Monthly []MonthlyPoint `json:"monthly"`
	Daily   []DailyPoint   `json:"daily"` // the most recent ~400 days
}

type GridPoint struct {
	T        string `json:"t"` // start of the half hour, UTC, "2026-12-19T00:30Z"
	Actual   *int   `json:"actual"`
	Forecast *int   `json:"forecast"`
	Index    string `json:"index"`
}

type GridData struct {
	Source string      `json:"source"`
	Region string      `json:"region"`
	Points []GridPoint `json:"points"`
}

type SourceStatus struct {
	OK       bool   `json:"ok"`
	Updated  string `json:"updated,omitempty"`
	Attempt  string `json:"attempt,omitempty"`
	Error    string `json:"error,omitempty"`
	Runs     int    `json:"runs"`
	Failures int    `json:"failures"`
}

type LiveData struct {
	Mode      string                  `json:"mode"`
	Generated string                  `json:"generated"`
	CO2       *CO2Data                `json:"co2"`
	Grid      *GridData               `json:"grid"`
	Status    map[string]SourceStatus `json:"status"`
}

type Live struct {
	cfg    Config
	client *http.Client
	path   string

	mu   sync.RWMutex
	data LiveData
	subs map[chan string]struct{}

	// refreshMu keeps two refreshes of the same source from running at once.
	refreshMu sync.Mutex
}

func NewLive(cfg Config) *Live {
	l := &Live{
		cfg:    cfg,
		client: &http.Client{Timeout: 30 * time.Second},
		path:   filepath.Join(cfg.DataDir, "live.json"),
		subs:   map[chan string]struct{}{},
		data:   LiveData{Mode: "server", Status: map[string]SourceStatus{}},
	}
	if b, err := os.ReadFile(l.path); err == nil {
		var saved LiveData
		if json.Unmarshal(b, &saved) == nil {
			l.data = saved
			l.data.Mode = "server"
			if l.data.Status == nil {
				l.data.Status = map[string]SourceStatus{}
			}
		}
	}
	return l
}

// Snapshot returns a copy that is safe to encode while the collector keeps running.
func (l *Live) Snapshot() LiveData {
	l.mu.RLock()
	defer l.mu.RUnlock()
	out := l.data
	out.Generated = time.Now().UTC().Format(time.RFC3339)
	out.Status = make(map[string]SourceStatus, len(l.data.Status))
	for k, v := range l.data.Status {
		out.Status[k] = v
	}
	return out
}

// ----------------------------------------------------------------- schedule

// Run polls until ctx ends. The first round starts at once.
func (l *Live) Run(ctx context.Context) {
	l.RefreshAll(ctx)
	grid := time.NewTicker(time.Duration(l.cfg.LiveGridMinutes) * time.Minute)
	co2 := time.NewTicker(time.Duration(l.cfg.LiveCO2Minutes) * time.Minute)
	defer grid.Stop()
	defer co2.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-grid.C:
			l.Refresh(ctx, "grid")
		case <-co2.C:
			l.Refresh(ctx, "co2")
		}
	}
}

func (l *Live) RefreshAll(ctx context.Context) {
	l.Refresh(ctx, "co2")
	l.Refresh(ctx, "grid")
}

// Refresh fetches one source. A failure keeps the previous data and is
// recorded in the status, so the website can say the numbers are stale.
func (l *Live) Refresh(ctx context.Context, source string) error {
	l.refreshMu.Lock()
	defer l.refreshMu.Unlock()

	var err error
	switch source {
	case "co2":
		var d *CO2Data
		if d, err = l.fetchCO2(ctx); err == nil {
			l.mu.Lock()
			l.data.CO2 = d
			l.mu.Unlock()
		}
	case "grid":
		var pts []GridPoint
		if pts, err = l.fetchGrid(ctx); err == nil {
			l.mu.Lock()
			l.data.Grid = mergeGrid(l.data.Grid, pts, l.cfg.LiveGridRegion, time.Now())
			l.mu.Unlock()
		}
	default:
		return fmt.Errorf("unknown source %q", source)
	}

	now := time.Now().UTC().Format(time.RFC3339)
	l.mu.Lock()
	st := l.data.Status[source]
	st.Runs++
	st.Attempt = now
	if err != nil {
		st.OK, st.Error = false, err.Error()
		st.Failures++
		log.Printf("live: %s: %v", source, err)
	} else {
		st.OK, st.Error, st.Updated = true, "", now
	}
	l.data.Status[source] = st
	l.mu.Unlock()

	if err == nil {
		if perr := l.persist(); perr != nil {
			log.Printf("live: could not save: %v", perr)
		}
		l.publish(source)
	}
	return err
}

func (l *Live) persist() error {
	snap := l.Snapshot()
	b, err := json.Marshal(snap)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(l.path), 0o755); err != nil {
		return err
	}
	tmp := l.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, l.path)
}

// ---------------------------------------------------------- server-sent events

func (l *Live) subscribe() (chan string, func()) {
	ch := make(chan string, 8)
	l.mu.Lock()
	l.subs[ch] = struct{}{}
	l.mu.Unlock()
	return ch, func() {
		l.mu.Lock()
		delete(l.subs, ch)
		l.mu.Unlock()
	}
}

func (l *Live) publish(source string) {
	l.mu.RLock()
	defer l.mu.RUnlock()
	for ch := range l.subs {
		select {
		case ch <- source:
		default: // a slow reader just misses a nudge; it refetches on the next one
		}
	}
}

// ------------------------------------------------------------------- fetching

func (l *Live) get(ctx context.Context, url string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "co2-story-collector (student project)")
	req.Header.Set("Accept", "*/*")
	resp, err := l.client.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		return nil, fmt.Errorf("%s answered HTTP %d", url, resp.StatusCode)
	}
	return resp.Body, nil
}

func (l *Live) fetchCO2(ctx context.Context) (*CO2Data, error) {
	mb, err := l.get(ctx, l.cfg.LiveNOAABase+"/co2_mm_mlo.txt")
	if err != nil {
		return nil, err
	}
	defer mb.Close()
	monthly, err := parseNOAAMonthly(mb)
	if err != nil {
		return nil, err
	}
	db, err := l.get(ctx, l.cfg.LiveNOAABase+"/co2_daily_mlo.txt")
	if err != nil {
		return nil, err
	}
	defer db.Close()
	daily, err := parseNOAADaily(db)
	if err != nil {
		return nil, err
	}
	if len(daily) > 400 {
		daily = daily[len(daily)-400:]
	}
	return &CO2Data{Source: "NOAA Global Monitoring Laboratory, Mauna Loa", Monthly: monthly, Daily: daily}, nil
}

func (l *Live) fetchGrid(ctx context.Context) ([]GridPoint, error) {
	l.mu.RLock()
	have := l.data.Grid != nil && len(l.data.Grid.Points) > 0
	l.mu.RUnlock()
	back := 48 * time.Hour
	if !have {
		back = 7 * 24 * time.Hour // first run: fill a week of history
	}
	now := time.Now().UTC()
	const layout = "2006-01-02T15:04Z"
	url := fmt.Sprintf("%s/intensity/%s/%s", l.cfg.LiveGridBase, now.Add(-back).Format(layout), now.Add(24*time.Hour).Format(layout))
	body, err := l.get(ctx, url)
	if err != nil {
		return nil, err
	}
	defer body.Close()
	return parseGrid(body)
}

// ------------------------------------------------------------------- parsing

func parseNOAAMonthly(r io.Reader) ([]MonthlyPoint, error) {
	var out []MonthlyPoint
	sc := bufio.NewScanner(r)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		f := strings.Fields(line)
		if len(f) < 5 {
			continue
		}
		y, e1 := strconv.Atoi(f[0])
		m, e2 := strconv.Atoi(f[1])
		avg, e3 := strconv.ParseFloat(f[3], 64)
		trend, e4 := strconv.ParseFloat(f[4], 64)
		if e1 != nil || e2 != nil || e3 != nil || e4 != nil || avg < 0 {
			continue // -99.99 marks a missing month
		}
		if trend < 0 {
			trend = avg
		}
		out = append(out, MonthlyPoint{D: fmt.Sprintf("%04d-%02d", y, m), Avg: avg, Trend: trend})
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	if len(out) == 0 {
		return nil, errors.New("NOAA monthly file had no readable rows")
	}
	return out, nil
}

func parseNOAADaily(r io.Reader) ([]DailyPoint, error) {
	var out []DailyPoint
	sc := bufio.NewScanner(r)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		f := strings.Fields(line)
		if len(f) < 5 {
			continue
		}
		y, e1 := strconv.Atoi(f[0])
		m, e2 := strconv.Atoi(f[1])
		d, e3 := strconv.Atoi(f[2])
		ppm, e4 := strconv.ParseFloat(f[4], 64)
		if e1 != nil || e2 != nil || e3 != nil || e4 != nil || ppm < 0 {
			continue
		}
		out = append(out, DailyPoint{D: fmt.Sprintf("%04d-%02d-%02d", y, m, d), PPM: ppm})
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	if len(out) == 0 {
		return nil, errors.New("NOAA daily file had no readable rows")
	}
	return out, nil
}

func parseGrid(r io.Reader) ([]GridPoint, error) {
	var doc struct {
		Data []struct {
			From      string `json:"from"`
			Intensity struct {
				Forecast *int   `json:"forecast"`
				Actual   *int   `json:"actual"`
				Index    string `json:"index"`
			} `json:"intensity"`
		} `json:"data"`
	}
	if err := json.NewDecoder(io.LimitReader(r, 8<<20)).Decode(&doc); err != nil {
		return nil, fmt.Errorf("grid answer is not JSON: %w", err)
	}
	if len(doc.Data) == 0 {
		return nil, errors.New("grid answer had no data")
	}
	out := make([]GridPoint, 0, len(doc.Data))
	for _, d := range doc.Data {
		out = append(out, GridPoint{T: d.From, Actual: d.Intensity.Actual, Forecast: d.Intensity.Forecast, Index: d.Intensity.Index})
	}
	return out, nil
}

// mergeGrid adds new half hours to the stored series (a newer value for the
// same half hour replaces the older one, because "actual" arrives later than
// the forecast) and drops anything older than gridKeepDays.
func mergeGrid(old *GridData, add []GridPoint, region string, now time.Time) *GridData {
	byTime := map[string]GridPoint{}
	if old != nil {
		for _, p := range old.Points {
			byTime[p.T] = p
		}
	}
	for _, p := range add {
		byTime[p.T] = p
	}
	cutoff := now.UTC().Add(-gridKeepDays * 24 * time.Hour).Format("2006-01-02T15:04Z")
	pts := make([]GridPoint, 0, len(byTime))
	for _, p := range byTime {
		if p.T >= cutoff {
			pts = append(pts, p)
		}
	}
	sort.Slice(pts, func(i, j int) bool { return pts[i].T < pts[j].T })
	return &GridData{Source: "National Energy System Operator, Carbon Intensity API", Region: region, Points: pts}
}

// ------------------------------------------------------------------ handlers

func (s *Server) handleLive(w http.ResponseWriter, _ *http.Request) {
	if s.live == nil {
		jsonError(w, http.StatusServiceUnavailable, "live_disabled", "Live data collection is switched off on this server.")
		return
	}
	writeJSON(w, http.StatusOK, s.live.Snapshot())
}

func (s *Server) handleLiveStream(w http.ResponseWriter, r *http.Request) {
	if s.live == nil {
		jsonError(w, http.StatusServiceUnavailable, "live_disabled", "Live data collection is switched off on this server.")
		return
	}
	fl, ok := w.(http.Flusher)
	if !ok {
		jsonError(w, http.StatusInternalServerError, "no_stream", "Streaming is not supported here.")
		return
	}
	// The server-wide write timeout would cut a long-lived stream; lift it for this one.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Time{})
	h := w.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-cache")
	h.Set("X-Accel-Buffering", "no") // tell nginx not to hold the events back
	w.WriteHeader(http.StatusOK)
	fmt.Fprint(w, "retry: 5000\n\n")
	fl.Flush()

	ch, cancel := s.live.subscribe()
	defer cancel()
	beat := time.NewTicker(25 * time.Second)
	defer beat.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case src := <-ch:
			fmt.Fprintf(w, "event: update\ndata: %s\n\n", src)
			fl.Flush()
		case <-beat.C:
			fmt.Fprint(w, ": keep-alive\n\n")
			fl.Flush()
		}
	}
}

// handleLiveRefresh lets the administrator pull fresh data now.
func (s *Server) handleLiveRefresh(w http.ResponseWriter, r *http.Request) {
	if s.live == nil {
		jsonError(w, http.StatusServiceUnavailable, "live_disabled", "Live data collection is switched off on this server.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	s.live.RefreshAll(ctx)
	writeJSON(w, http.StatusOK, s.live.Snapshot().Status)
}
