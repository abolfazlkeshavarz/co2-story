#!/usr/bin/env python3
"""Transform the raw CSV files into the compact JSON files the website reads.

Run from the repository root (after fetch_data.py):

    python preprocessing/build_dataset.py

Inputs  (data/raw/):   owid-co2-data.csv, un-regions.csv, SOURCES.json
Outputs (web/public/data/):
    meta.json          sources, parameters, data-quality counters
    insights.json      every number quoted in the narrative text
    world.json         global yearly emissions 1850-LAST_YEAR
    groups.json        annual + cumulative emissions of the biggest emitters
    panel.json         country x year table 1990-LAST_YEAR (scatter + dumbbell)
    trajectories.json  per-capita emissions 1950-LAST_YEAR (line chart)

Only the standard library is used, and the output is deterministic: running it
twice on the same raw files gives byte-identical results.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

LAST_YEAR = 2024          # newest year used; later years in the source are projections
WORLD_FROM = 1850         # land-use-change estimates start here
PANEL_FROM = 1990         # consumption-based accounting starts here
TRAJ_FROM = 1950
MAX_GAP = 2               # longest run of missing years that may be interpolated
GDP_LAST_YEAR = 2022      # last year of the Maddison Project data
TRAJ_MIN_POP = 50_000     # per-person trends skip country-years with fewer inhabitants (tiny denominators)

# Entities drawn individually in the "who built the stock" chart. Their
# CO2 is summed against the world total; the remainder is "Rest of world".
GROUPS = [
    ("China", "China"),
    ("United States", "United States"),
    ("India", "India"),
    ("Russia", "Russia"),
    ("Japan", "Japan"),
    ("Germany", "Germany"),
    ("United Kingdom", "United Kingdom"),
    ("Iran", "Iran"),
    ("Italy", "Italy"),
]

# The UN M49 table has no region for Taiwan (it is listed without one), so the
# one missing assignment is made by hand and disclosed in the methodology.
REGION_OVERRIDES = {"TWN": ("Asia", "Eastern Asia")}
# Same story for the numeric ISO 3166-1 code that the map joins on.
NUMERIC_OVERRIDES = {"TWN": 158}

# Fields of the country panel: output key -> (decimals, description)
PANEL_FIELDS = {
    "pop": 0,      # people
    "co2pc": 2,    # tonnes CO2 per person, production-based
    "gdppc": 0,    # international-$ (2011 prices) per person
    "conspc": 2,   # tonnes CO2 per person, consumption-based
    "co2": 1,      # Mt CO2, production-based
    "cons": 1,     # Mt CO2, consumption-based
}


# --------------------------------------------------------------------- helpers
def to_float(value: str | None) -> float | None:
    """Parse a CSV cell; empty or malformed cells become None (never 0)."""
    if value is None:
        return None
    value = value.strip()
    if value == "":
        return None
    try:
        number = float(value)
    except ValueError:
        return None
    if number != number or number in (float("inf"), float("-inf")):
        return None
    return number


def rnd(value: float | None, decimals: int):
    if value is None:
        return None
    rounded = round(value, decimals)
    return int(rounded) if decimals == 0 else rounded


def interpolate_short_gaps(values: list, max_gap: int = MAX_GAP) -> tuple[list, int]:
    """Linearly fill interior runs of None no longer than max_gap.

    Leading/trailing gaps and longer runs stay missing: extrapolating or
    bridging long holes would invent data. Returns (new_list, cells_filled).
    """
    out = list(values)
    filled = 0
    i = 0
    n = len(out)
    while i < n:
        if out[i] is not None:
            i += 1
            continue
        j = i
        while j < n and out[j] is None:
            j += 1
        interior = i > 0 and j < n
        if interior and (j - i) <= max_gap:
            start, end = out[i - 1], out[j]
            span = j - i + 1
            for k in range(i, j):
                out[k] = start + (end - start) * (k - i + 1) / span
                filled += 1
        i = j
    return out, filled


def numeric_code(iso: str, region_row: dict, regions: dict) -> int | None:
    """ISO 3166-1 numeric code (the id used by the map geometry), or None."""
    if iso in NUMERIC_OVERRIDES:
        return NUMERIC_OVERRIDES[iso]
    raw = (regions.get(iso) or {}).get("country-code", "")
    return int(raw) if raw.strip().isdigit() else None


def read_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def write_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), sort_keys=False)
    # newline="\n": identical bytes on Windows, macOS and Linux
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(text + "\n")


# ------------------------------------------------------------------- the build
def build(raw_dir: Path, out_dir: Path) -> dict:
    owid = read_csv(raw_dir / "owid-co2-data.csv")
    regions = {r["alpha-3"]: r for r in read_csv(raw_dir / "un-regions.csv")}
    sources = json.loads((raw_dir / "SOURCES.json").read_text(encoding="utf-8"))

    # index: entity -> year -> row
    by_entity: dict[str, dict[int, dict]] = {}
    iso_of: dict[str, str] = {}
    for row in owid:
        year = int(row["year"])
        by_entity.setdefault(row["country"], {})[year] = row
        if row["iso_code"]:
            iso_of[row["country"]] = row["iso_code"]

    def value(entity: str, year: int, column: str):
        row = by_entity.get(entity, {}).get(year)
        return to_float(row[column]) if row else None

    quality: dict = {"raw_rows": len(owid), "interpolated_cells": {}, "missing_cells": {}}

    # ----------------------------------------------------------------- world
    world_years = list(range(WORLD_FROM, LAST_YEAR + 1))
    world = [
        {
            "year": y,
            "fossil": rnd(value("World", y, "co2"), 1),
            "luc": rnd(value("World", y, "land_use_change_co2"), 1),
            "cumulative": rnd(value("World", y, "cumulative_co2"), 0),
            "population": rnd(value("World", y, "population"), 0),
        }
        for y in world_years
    ]
    write_json(out_dir / "world.json", {"unit": "Mt CO2", "rows": world})

    # ---------------------------------------------------------------- groups
    group_series = []
    named_annual = [0.0] * len(world_years)
    named_cum = [0.0] * len(world_years)
    for key, entity in GROUPS:
        annual = [value(entity, y, "co2") for y in world_years]
        cum = [value(entity, y, "cumulative_co2") for y in world_years]
        annual = [a if a is not None else 0.0 for a in annual]
        cum = [c if c is not None else 0.0 for c in cum]
        named_annual = [s + a for s, a in zip(named_annual, annual)]
        named_cum = [s + c for s, c in zip(named_cum, cum)]
        group_series.append({"key": key, "name": entity,
                             "annual": [rnd(a, 1) for a in annual],
                             "cumulative": [rnd(c, 0) for c in cum]})
    world_annual = [w["fossil"] or 0.0 for w in world]
    world_cum = [w["cumulative"] or 0.0 for w in world]
    group_series.append({
        "key": "Rest", "name": "Rest of world (incl. international transport)",
        "annual": [rnd(max(w - n, 0.0), 1) for w, n in zip(world_annual, named_annual)],
        "cumulative": [rnd(max(w - n, 0.0), 0) for w, n in zip(world_cum, named_cum)],
    })
    write_json(out_dir / "groups.json", {"unit": "Mt CO2", "years": world_years, "series": group_series})

    # ----------------------------------------------------------------- panel
    panel_years = list(range(PANEL_FROM, LAST_YEAR + 1))
    panel: dict[str, dict] = {}
    countries_meta: dict[str, dict] = {}
    skipped_no_region = []
    interpolated = {k: 0 for k in PANEL_FIELDS}

    for entity, iso in sorted(iso_of.items(), key=lambda kv: kv[1]):
        if not any(value(entity, y, "co2_per_capita") is not None for y in panel_years):
            continue
        region_row = regions.get(iso)
        if iso in REGION_OVERRIDES:
            region_row = {"region": REGION_OVERRIDES[iso][0], "sub-region": REGION_OVERRIDES[iso][1]}
        if region_row is None or not region_row["region"]:
            skipped_no_region.append(entity)
            continue

        raw_cols = {
            "pop": [value(entity, y, "population") for y in panel_years],
            "co2pc": [value(entity, y, "co2_per_capita") for y in panel_years],
            "conspc": [value(entity, y, "consumption_co2_per_capita") for y in panel_years],
            "co2": [value(entity, y, "co2") for y in panel_years],
            "cons": [value(entity, y, "consumption_co2") for y in panel_years],
        }
        # A country with people cannot emit exactly nothing: a zero in the
        # consumption accounts is a source artefact (Namibia 1990), so it is missing.
        for field in ("cons", "conspc"):
            raw_cols[field] = [None if v == 0 else v for v in raw_cols[field]]
        gdp = [value(entity, y, "gdp") for y in panel_years]
        raw_cols["gdppc"] = [
            (g / p) if (g is not None and p) else None
            for g, p in zip(gdp, raw_cols["pop"])
        ]

        cols = {}
        for field, series in raw_cols.items():
            if field in ("gdppc", "co2pc", "pop"):
                # Only the continuous per-capita / population series are
                # interpolated, and only across short interior gaps.
                filled_series, n = interpolate_short_gaps(series)
                interpolated[field] += n
            else:
                filled_series = series
            cols[field] = [rnd(v, PANEL_FIELDS[field]) for v in filled_series]
        panel[iso] = cols
        countries_meta[iso] = {
            "n": entity,
            "r": region_row["region"],
            "sr": region_row["sub-region"],
            "id": numeric_code(iso, region_row, regions),
        }

    write_json(out_dir / "panel.json", {
        "years": panel_years,
        "fields": {
            "pop": "people",
            "co2pc": "t CO2 per person (production-based)",
            "gdppc": "international-$ (2011 prices) per person",
            "conspc": "t CO2 per person (consumption-based)",
            "co2": "Mt CO2 (production-based)",
            "cons": "Mt CO2 (consumption-based)",
        },
        "countries": countries_meta,
        "data": panel,
    })

    # ---------------------------------------------------------- trajectories
    traj_years = list(range(TRAJ_FROM, LAST_YEAR + 1))
    trajectories: dict[str, list] = {}
    for entity, iso in sorted(iso_of.items(), key=lambda kv: kv[1]):
        if iso not in panel:
            continue
        series = [
            rnd(value(entity, y, "co2_per_capita"), 2)
            if (value(entity, y, "population") or 0) >= TRAJ_MIN_POP else None
            for y in traj_years
        ]
        if any(v is not None for v in series):
            trajectories[iso] = series
    trajectories["WORLD"] = [rnd(value("World", y, "co2_per_capita"), 2) for y in traj_years]
    write_json(out_dir / "trajectories.json", {"years": traj_years, "series": trajectories})

    # --------------------------------------------------------------- quality
    n_countries = len(panel)
    quality["countries_in_panel"] = n_countries
    quality["countries_skipped_no_un_region"] = skipped_no_region
    quality["interpolated_cells"] = interpolated
    gdp_years = [y for y in panel_years if y <= GDP_LAST_YEAR]
    quality["missing_cells"] = {
        "gdppc_1990_2022": sum(
            1 for iso in panel for y in gdp_years
            if panel[iso]["gdppc"][y - PANEL_FROM] is None),
        "conspc_1990_2024": sum(
            1 for iso in panel for y in panel_years
            if panel[iso]["conspc"][y - PANEL_FROM] is None),
        "co2pc_1990_2024": sum(
            1 for iso in panel for y in panel_years
            if panel[iso]["co2pc"][y - PANEL_FROM] is None),
    }
    quality["countries_without_any_gdp"] = sum(
        1 for iso in panel if all(v is None for v in panel[iso]["gdppc"]))
    quality["countries_with_consumption_data"] = sum(
        1 for iso in panel if any(v is not None for v in panel[iso]["conspc"]))
    quality["total_cells_per_field"] = n_countries * len(panel_years)

    # -------------------------------------------------------------- insights
    insights = compute_insights(by_entity, value, panel, countries_meta, group_series, world_years)
    write_json(out_dir / "insights.json", insights)

    meta = {
        "title": "The Carbon Ledger",
        "last_year": LAST_YEAR,
        "gdp_last_year": GDP_LAST_YEAR,
        "world_from": WORLD_FROM,
        "panel_from": PANEL_FROM,
        "traj_from": TRAJ_FROM,
        "traj_min_pop": TRAJ_MIN_POP,
        "max_interpolated_gap_years": MAX_GAP,
        "sources": sources,
        "quality": quality,
    }
    write_json(out_dir / "meta.json", meta)
    return meta


def compute_insights(by_entity, value, panel, countries_meta, group_series, world_years) -> dict:
    """Every figure quoted in the narrative is computed here, not typed by hand."""
    ins: dict = {}
    f0 = value("World", WORLD_FROM, "co2")
    f1 = value("World", LAST_YEAR, "co2")
    ins["world"] = {
        "fossil_start": f0, "fossil_end": f1, "multiple": f1 / f0 if f0 else None,
        "luc_end": value("World", LAST_YEAR, "land_use_change_co2"),
        "cumulative_end": value("World", LAST_YEAR, "cumulative_co2"),
        "per_capita_end": value("World", LAST_YEAR, "co2_per_capita"),
    }
    prev, cur = value("World", 2019, "co2"), value("World", 2020, "co2")
    ins["world"]["drop_2020_pct"] = (cur / prev - 1) * 100 if prev and cur else None
    # last year the world total fell year-on-year outside of well-known shocks
    ins["world"]["peak_year"] = max(
        range(WORLD_FROM, LAST_YEAR + 1), key=lambda y: value("World", y, "co2") or 0)

    # year China's annual emissions permanently exceed the US
    overtake = None
    for y in range(1990, LAST_YEAR + 1):
        if all((value("China", yy, "co2") or 0) > (value("United States", yy, "co2") or 0)
               for yy in range(y, LAST_YEAR + 1)):
            overtake = y
            break
    ins["china_overtakes_us"] = overtake

    shares = {}
    for key, entity in GROUPS:
        shares[key] = {
            "cumulative_share": value(entity, LAST_YEAR, "share_global_cumulative_co2"),
            "annual_share": value(entity, LAST_YEAR, "share_global_co2"),
            "cumulative_mt": value(entity, LAST_YEAR, "cumulative_co2"),
            "per_capita": value(entity, LAST_YEAR, "co2_per_capita"),
            "population": value(entity, LAST_YEAR, "population"),
        }
    ins["shares"] = shares

    # per-capita ratio between the highest large emitter and the lowest populous one
    big = [(iso, panel[iso]["co2pc"][-1], panel[iso]["pop"][-1]) for iso in panel
           if panel[iso]["co2pc"][-1] is not None and (panel[iso]["pop"][-1] or 0) >= 50_000_000]
    big.sort(key=lambda t: t[1])
    if big:
        ins["percapita_extremes_50m"] = {
            "low": {"iso": big[0][0], "name": countries_meta[big[0][0]]["n"], "value": big[0][1]},
            "high": {"iso": big[-1][0], "name": countries_meta[big[-1][0]]["n"], "value": big[-1][1]},
        }

    # production vs consumption in the default year of the chart
    cmp_year = GDP_LAST_YEAR
    idx = cmp_year - PANEL_FROM
    rows = []
    for iso, cols in panel.items():
        p, c, pop = cols["co2pc"][idx], cols["conspc"][idx], cols["pop"][idx]
        if p and c and pop and pop >= 1_000_000 and (cols["co2"][idx] or 0) >= 5:
            rows.append({"iso": iso, "name": countries_meta[iso]["n"], "prod": p, "cons": c,
                         "ratio": c / p})
    rows.sort(key=lambda r: r["ratio"])
    ins["trade"] = {
        "year": cmp_year,
        "n_countries": len(rows),
        "top_importers": rows[-5:][::-1],
        "top_exporters": rows[:5],
    }

    if "percapita_extremes_50m" in ins:
        ext = ins["percapita_extremes_50m"]
        ins["percapita_ratio"] = ext["high"]["value"] / ext["low"]["value"] if ext["low"]["value"] else None

    # decoupling examples: peak and latest per-capita emissions
    decouple = {}
    for name in ("United Kingdom", "United States", "Germany", "Italy", "Iran", "China", "India"):
        series = [(y, value(name, y, "co2_per_capita")) for y in range(1950, LAST_YEAR + 1)]
        series = [(y, v) for y, v in series if v is not None]
        if not series:
            continue
        peak_y, peak_v = max(series, key=lambda t: t[1])
        last_v = series[-1][1]
        decouple[name] = {"peak_year": peak_y, "peak": peak_v, "latest": last_v,
                          "change_from_peak": (last_v - peak_v) / peak_v}
    ins["decoupling"] = decouple
    ins["regions"] = region_insights(panel, countries_meta)
    ins["distribution"] = distribution_insights(panel, countries_meta)
    return ins


def _weighted_median(pairs: list[tuple[float, float]]) -> float | None:
    """Median of values where each carries a weight (here: a country's population)."""
    pairs = sorted(pairs)
    total = sum(w for _, w in pairs)
    if not total:
        return None
    running = 0.0
    for v, w in pairs:
        running += w
        if running >= total / 2:
            return v
    return None


def region_insights(panel: dict, countries_meta: dict) -> dict:
    """Regional shares (of people and of CO2) in the first and last panel year."""
    out: dict = {}
    for label, i in (("first", 0), ("last", -1)):
        co2: dict[str, float] = {}
        pop: dict[str, float] = {}
        for iso, cols in panel.items():
            r = countries_meta[iso]["r"]
            if cols["co2"][i] is not None and cols["pop"][i]:
                co2[r] = co2.get(r, 0.0) + cols["co2"][i]
                pop[r] = pop.get(r, 0.0) + cols["pop"][i]
        t_co2, t_pop = sum(co2.values()), sum(pop.values())
        out[label] = {
            "co2_share": {r: v / t_co2 * 100 for r, v in co2.items()},
            "pop_share": {r: v / t_pop * 100 for r, v in pop.items()},
            "per_capita": {r: co2[r] * 1e6 / pop[r] for r in co2},
        }
    pc = out["last"]["per_capita"]
    out["ratio_oceania_africa"] = pc["Oceania"] / pc["Africa"] if pc.get("Oceania") and pc.get("Africa") else None
    return out


def distribution_insights(panel: dict, countries_meta: dict) -> dict:
    """Spread of per-person emissions across countries with at least one million people."""
    out: dict = {}
    for label, i in (("first", 0), ("last", -1)):
        rows = [(cols["co2pc"][i], cols["pop"][i], iso) for iso, cols in panel.items()
                if cols["co2pc"][i] and cols["pop"][i] and cols["pop"][i] >= 1_000_000]
        values = sorted(v for v, _, _ in rows)
        n = len(values)
        median = (values[n // 2] if n % 2 else (values[n // 2 - 1] + values[n // 2]) / 2) if n else None
        top = sorted(rows, reverse=True)[:3]
        out[label] = {
            "n": n,
            "median": median,
            "people_median": _weighted_median([(v, p) for v, p, _ in rows]),
            "top": [{"name": countries_meta[iso]["n"], "value": v} for v, _, iso in top],
            "max_over_median": (top[0][0] / median) if top and median else None,
        }
    return out


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--raw", type=Path, default=ROOT / "data" / "raw")
    parser.add_argument("--out", type=Path, default=ROOT / "web" / "public" / "data")
    args = parser.parse_args(argv)

    for needed in ("owid-co2-data.csv", "un-regions.csv", "SOURCES.json"):
        if not (args.raw / needed).exists():
            print(f"missing {args.raw / needed}; run: python preprocessing/fetch_data.py", file=sys.stderr)
            return 1
    meta = build(args.raw, args.out)
    q = meta["quality"]
    print(f"wrote JSON to {args.out}")
    print(f"countries in panel: {q['countries_in_panel']}; interpolated cells: {q['interpolated_cells']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
