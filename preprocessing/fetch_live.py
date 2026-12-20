#!/usr/bin/env python3
"""Write a snapshot of the live data for the static (GitHub Pages) site.

    python preprocessing/fetch_live.py

The Go server keeps collecting these numbers while it runs. GitHub Pages cannot,
so the Pages workflow runs this script at build time (and on a schedule) and the
site reads web/public/data/live-snapshot.json instead. The file has the same
shape as the server's /api/live answer, with mode "snapshot".

Sources (public, no key):
  * NOAA GML, Mauna Loa CO2, daily and monthly
  * UK Carbon Intensity API, half-hourly grid intensity

If a source is down the previous snapshot is kept for that part, so a bad day
never wipes the page. Only the Python standard library is used.
"""
from __future__ import annotations

import json
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "public" / "data" / "live-snapshot.json"

NOAA = "https://gml.noaa.gov/webdata/ccgg/trends/co2"
GRID = "https://api.carbonintensity.org.uk"
GRID_DAYS = 13  # the API answers at most 14 days per request


def get(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "co2-story-snapshot (student project)"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read().decode("utf-8")


def parse_monthly(text: str) -> list[dict]:
    rows = []
    for line in text.splitlines():
        f = line.split()
        if not f or f[0].startswith("#") or len(f) < 5:
            continue
        try:
            year, month, avg, trend = int(f[0]), int(f[1]), float(f[3]), float(f[4])
        except ValueError:
            continue
        if avg < 0:
            continue  # -99.99 marks a missing month
        rows.append({"d": f"{year:04d}-{month:02d}", "avg": avg, "trend": avg if trend < 0 else trend})
    if not rows:
        raise ValueError("NOAA monthly file had no readable rows")
    return rows


def parse_daily(text: str) -> list[dict]:
    rows = []
    for line in text.splitlines():
        f = line.split()
        if not f or f[0].startswith("#") or len(f) < 5:
            continue
        try:
            year, month, day, ppm = int(f[0]), int(f[1]), int(f[2]), float(f[4])
        except ValueError:
            continue
        if ppm < 0:
            continue
        rows.append({"d": f"{year:04d}-{month:02d}-{day:02d}", "ppm": ppm})
    if not rows:
        raise ValueError("NOAA daily file had no readable rows")
    return rows[-400:]


def parse_grid(text: str) -> list[dict]:
    data = json.loads(text).get("data") or []
    if not data:
        raise ValueError("grid answer had no data")
    out = []
    for d in data:
        i = d.get("intensity") or {}
        out.append({"t": d["from"], "actual": i.get("actual"), "forecast": i.get("forecast"), "index": i.get("index", "")})
    return sorted(out, key=lambda p: p["t"])


def fetch_co2() -> dict:
    return {
        "source": "NOAA Global Monitoring Laboratory, Mauna Loa",
        "monthly": parse_monthly(get(f"{NOAA}/co2_mm_mlo.txt")),
        "daily": parse_daily(get(f"{NOAA}/co2_daily_mlo.txt")),
    }


def fetch_grid(now: datetime) -> dict:
    fmt = "%Y-%m-%dT%H:%MZ"
    url = f"{GRID}/intensity/{(now - timedelta(days=GRID_DAYS)).strftime(fmt)}/{(now + timedelta(days=1)).strftime(fmt)}"
    return {
        "source": "National Energy System Operator, Carbon Intensity API",
        "region": "Great Britain",
        "points": parse_grid(get(url)),
    }


def build(previous: dict | None, now: datetime, fetchers=None) -> dict:
    """Fetch every source; where one fails keep what the previous snapshot had."""
    fetchers = fetchers or {"co2": fetch_co2, "grid": lambda: fetch_grid(now)}
    previous = previous or {}
    stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    snap: dict = {"mode": "snapshot", "generated": stamp, "co2": None, "grid": None, "status": {}}
    for name, fn in fetchers.items():
        old_status = (previous.get("status") or {}).get(name, {})
        try:
            snap[name] = fn()
            snap["status"][name] = {"ok": True, "updated": stamp, "attempt": stamp, "error": ""}
        except Exception as exc:  # network, parsing: keep the old data, say so
            snap[name] = previous.get(name)
            snap["status"][name] = {"ok": False, "updated": old_status.get("updated", ""), "attempt": stamp, "error": str(exc)}
            print(f"warning: {name}: {exc}", file=sys.stderr)
    return snap


def main() -> int:
    previous = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else None
    snap = build(previous, datetime.now(timezone.utc))
    if snap["co2"] is None and snap["grid"] is None:
        print("error: no source answered and there is no earlier snapshot", file=sys.stderr)
        return 1
    OUT.write_text(json.dumps(snap, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(snap['co2']['monthly']) if snap['co2'] else 0} monthly, "
          f"{len(snap['grid']['points']) if snap['grid'] else 0} grid points")
    return 0


if __name__ == "__main__":
    sys.exit(main())
