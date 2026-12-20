package main

import (
	"bufio"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const noaaMonthly = `# comment
#
1958   3    1958.2027      315.71      314.44     -1     -9.99     -0.99
1958   4    1958.2877      317.45      315.16     -1     -9.99     -0.99
1958   5    1958.3699      317.51      314.69     -1     -9.99     -0.99
1958   6    1958.4548      -99.99      315.15     -1     -9.99     -0.99
2026  11    2026.8750      429.18      431.13     25      0.55      0.21
`

const noaaDaily = `# comment
 2026  12  17  2026.9589    430.78
 2026  12  18  2026.9616    -999.99
 2026  12  19  2026.9644    430.57
`

func TestParseNOAA(t *testing.T) {
	m, err := parseNOAAMonthly(strings.NewReader(noaaMonthly))
	if err != nil {
		t.Fatal(err)
	}
	if len(m) != 4 { // the -99.99 month is dropped
		t.Fatalf("monthly rows = %d, want 4", len(m))
	}
	if m[0].D != "1958-03" || m[0].Avg != 315.71 || m[0].Trend != 314.44 {
		t.Errorf("first row = %+v", m[0])
	}
	d, err := parseNOAADaily(strings.NewReader(noaaDaily))
	if err != nil {
		t.Fatal(err)
	}
	if len(d) != 2 || d[1].D != "2026-12-19" || d[1].PPM != 430.57 {
		t.Errorf("daily = %+v", d)
	}
	if _, err := parseNOAADaily(strings.NewReader("# only comments\n")); err == nil {
		t.Error("an empty file should be an error")
	}
}

func TestParseGrid(t *testing.T) {
	body := `{"data":[
	 {"from":"2026-12-19T00:00Z","to":"2026-12-19T00:30Z","intensity":{"forecast":126,"actual":43,"index":"low"}},
	 {"from":"2026-12-19T00:30Z","to":"2026-12-19T01:00Z","intensity":{"forecast":130,"actual":null,"index":"moderate"}}]}`
	pts, err := parseGrid(strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	if len(pts) != 2 || *pts[0].Actual != 43 || pts[1].Actual != nil || *pts[1].Forecast != 130 {
		t.Errorf("points = %+v", pts)
	}
	if _, err := parseGrid(strings.NewReader(`{}`)); err == nil {
		t.Error("an answer without data should be an error")
	}
	if _, err := parseGrid(strings.NewReader(`not json`)); err == nil {
		t.Error("a non-JSON answer should be an error")
	}
}

func ip(v int) *int { return &v }

func TestMergeGrid(t *testing.T) {
	now := time.Date(2026, 12, 20, 12, 0, 0, 0, time.UTC)
	old := &GridData{Points: []GridPoint{
		{T: "2026-12-01T00:00Z", Forecast: ip(100)}, // older than 14 days: dropped
		{T: "2026-12-19T00:00Z", Forecast: ip(126)}, // forecast only so far
		{T: "2026-12-19T00:30Z", Forecast: ip(130), Actual: ip(50)},
	}}
	add := []GridPoint{
		{T: "2026-12-19T00:00Z", Forecast: ip(126), Actual: ip(43)}, // actual has arrived
		{T: "2026-12-19T01:00Z", Forecast: ip(140)},
	}
	got := mergeGrid(old, add, "Great Britain", now)
	if len(got.Points) != 3 {
		t.Fatalf("points = %d, want 3: %+v", len(got.Points), got.Points)
	}
	if got.Points[0].Actual == nil || *got.Points[0].Actual != 43 {
		t.Errorf("a later reading should replace the forecast-only point: %+v", got.Points[0])
	}
	for i := 1; i < len(got.Points); i++ {
		if got.Points[i-1].T >= got.Points[i].T {
			t.Error("points must be sorted by time")
		}
	}
}

// fakeSources serves the two NOAA files and the grid range endpoint.
func fakeSources(t *testing.T, gridOK *atomic.Bool) (noaa, grid *httptest.Server) {
	t.Helper()
	noaa = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasSuffix(r.URL.Path, "co2_mm_mlo.txt"):
			_, _ = w.Write([]byte(noaaMonthly))
		case strings.HasSuffix(r.URL.Path, "co2_daily_mlo.txt"):
			_, _ = w.Write([]byte(noaaDaily))
		default:
			http.NotFound(w, r)
		}
	}))
	grid = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !gridOK.Load() {
			http.Error(w, "down", http.StatusInternalServerError)
			return
		}
		if !strings.HasPrefix(r.URL.Path, "/intensity/") {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write([]byte(`{"data":[{"from":"2026-12-19T00:00Z","to":"2026-12-19T00:30Z","intensity":{"forecast":126,"actual":43,"index":"low"}}]}`))
	}))
	t.Cleanup(func() { noaa.Close(); grid.Close() })
	return
}

func testLive(t *testing.T, noaa, grid *httptest.Server) *Live {
	t.Helper()
	cfg := Config{DataDir: t.TempDir(), LiveGridMinutes: 30, LiveCO2Minutes: 360,
		LiveNOAABase: noaa.URL, LiveGridBase: grid.URL, LiveGridRegion: "Great Britain"}
	return NewLive(cfg)
}

func TestRefreshKeepsDataWhenASourceFails(t *testing.T) {
	up := &atomic.Bool{}
	up.Store(true)
	noaa, grid := fakeSources(t, up)
	l := testLive(t, noaa, grid)

	l.RefreshAll(context.Background())
	snap := l.Snapshot()
	if snap.CO2 == nil || len(snap.CO2.Monthly) != 4 || snap.Grid == nil || len(snap.Grid.Points) != 1 {
		t.Fatalf("first refresh: %+v", snap)
	}
	if !snap.Status["co2"].OK || !snap.Status["grid"].OK {
		t.Errorf("status = %+v", snap.Status)
	}

	up.Store(false) // the grid API goes down
	if err := l.Refresh(context.Background(), "grid"); err == nil {
		t.Fatal("expected an error while the grid API is down")
	}
	snap = l.Snapshot()
	if snap.Grid == nil || len(snap.Grid.Points) != 1 {
		t.Error("old grid data must survive a failed refresh")
	}
	st := snap.Status["grid"]
	if st.OK || st.Failures != 1 || st.Error == "" || st.Updated == "" {
		t.Errorf("grid status after failure = %+v", st)
	}
	if !snap.Status["co2"].OK {
		t.Error("one failing source must not affect the other")
	}
}

func TestLiveSurvivesRestart(t *testing.T) {
	up := &atomic.Bool{}
	up.Store(true)
	noaa, grid := fakeSources(t, up)
	l := testLive(t, noaa, grid)
	l.RefreshAll(context.Background())

	again := NewLive(l.cfg) // same data dir: the history is read back from live.json
	snap := again.Snapshot()
	if snap.CO2 == nil || snap.Grid == nil || len(snap.Grid.Points) != 1 {
		t.Fatalf("history was not restored: %+v", snap)
	}
}

func TestLiveEndpoints(t *testing.T) {
	up := &atomic.Bool{}
	up.Store(true)
	noaa, grid := fakeSources(t, up)
	l := testLive(t, noaa, grid)
	l.RefreshAll(context.Background())
	s := &Server{cfg: l.cfg, live: l, auth: NewAuth("pw", "secret")}

	rec := httptest.NewRecorder()
	s.handleLive(rec, httptest.NewRequest("GET", "/api/live", nil))
	var got LiveData
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil || rec.Code != 200 || got.Mode != "server" || got.CO2 == nil {
		t.Fatalf("GET /api/live: code %d err %v body %s", rec.Code, err, rec.Body.String())
	}

	// no live collector: a clear 503, not a crash
	off := &Server{cfg: l.cfg}
	rec = httptest.NewRecorder()
	off.handleLive(rec, httptest.NewRequest("GET", "/api/live", nil))
	if rec.Code != http.StatusServiceUnavailable {
		t.Errorf("disabled live data answered %d", rec.Code)
	}

	// the refresh endpoint is admin-only
	h := s.routes()
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("POST", "/api/admin/live/refresh", nil))
	if rec.Code != http.StatusUnauthorized && rec.Code != http.StatusForbidden {
		t.Errorf("refresh without a session answered %d", rec.Code)
	}
}

func TestLiveStreamSendsUpdates(t *testing.T) {
	up := &atomic.Bool{}
	up.Store(true)
	noaa, grid := fakeSources(t, up)
	l := testLive(t, noaa, grid)
	s := &Server{cfg: l.cfg, live: l, auth: NewAuth("pw", "secret")}
	ts := httptest.NewServer(s.routes())
	defer ts.Close()

	resp, err := http.Get(ts.URL + "/api/live/stream")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if ct := resp.Header.Get("Content-Type"); ct != "text/event-stream" {
		t.Fatalf("content type = %q", ct)
	}
	lines := make(chan string, 16)
	go func() {
		sc := bufio.NewScanner(resp.Body)
		for sc.Scan() {
			lines <- sc.Text()
		}
	}()
	time.Sleep(100 * time.Millisecond) // let the handler subscribe
	if err := l.Refresh(context.Background(), "grid"); err != nil {
		t.Fatal(err)
	}
	deadline := time.After(3 * time.Second)
	for {
		select {
		case ln := <-lines:
			if ln == "data: grid" {
				return
			}
		case <-deadline:
			t.Fatal("no update event arrived")
		}
	}
}
