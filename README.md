# The Carbon Ledger

An interactive data story about CO₂ emissions since 1850, made with HTML, CSS, TypeScript and D3.js. It looks at the same question from three sides: who emitted the most in total, who emits the most per person, and who is responsible once you count the goods a country imports.

Live site: https://abolfazlkeshavarz.github.io/co2-story/

Author: Abolfazl

## What's on the page

Header, hero (title, subtitle with group and team), Section 1 "About this project" (description and data at hand), then nine chapters:

1. The problem: global emissions over time, with an uncertainty band (line)
2. Who built the stock: stacked area of the biggest emitters, yearly or running total
3. Income vs. emissions per person: animated bubble chart, 1990 to 2022
4. Production vs. consumption: which countries import or export emissions (dumbbell)
5. Is the curve bending: per-person trends, pick any country
6. Comparing categories: grouped bars, heatmap, 100% stacked bars, waffle chart, circle packing
7. Distribution: box plot with every country as a dot, ridgeline plot
8. Where: choropleth world map with four projections
9. Takeaway

Then the course roadmap, the methodology (sources, cleaning, processing, limitations), the team and the footer.

## The course roadmap, phase by phase

The site doubles as teaching material. A roadmap bar under the header (and the cards in the "Roadmap" section) leads through the eight phases of the course (plus a ninth, beyond the course), one after another; "Whole project" is the finished site.

**One page or many.** The self-hosted server build gives every phase its own page (`phase-1.html` … `phase-9.html`) and keeps the whole project on `index.html`. The GitHub Pages build is a single page: the same phases open inside `index.html` as `#/phase/N` (the workflow sets `VITE_SINGLE_PAGE=true`). The table below shows the single-page address; on the server use `phase-N.html`. Old `#/phase/N` links on the server redirect to the page.

| Phase | Task | Page (server build: `phase-N.html`) |
|---|---|---|
| 1 | Critique a real visualization | `#/phase/1`: critique of the "flatten the curve" diagram, with a D3 redraw |
| 2 | Colour and perception on trial | `#/phase/2`: seven verdicts with six interactive demonstrations |
| 3 | One message, two chart types | `#/phase/3`: four cases, eight charts, built from this project's data |
| 4 | Technology and data-handling plan | `#/phase/4`: repository, Pages URL, skills, stack, pipeline |
| 5 | Group proposal | `#/phase/5`: team, questions, audience, datasets, visualization ideas |
| 6 | Website part 1: comparing categories | `#/phase/6`: homepage plus chapters 4 and 6 |
| 7 | Website part 2: time and distribution | `#/phase/7`: everything in phase 6 plus chapters 1, 2, 3, 5 and 7 |
| 8 | Website part 3: spatial data | `#/phase/8`: everything in phase 7 plus the map (chapter 8) |
| 9 | Beyond the course: live data | `#/phase/9`: everything in phase 8 plus chapter 9, numbers measured now |

Phases 6 to 8 are cumulative: each shows the website as it stood after that task. They reuse the same chapter code as the whole project, so there is nothing to keep in sync. Each phase page opens with the original task and a list of what it delivers.

## Live data (chapter 9)

The yearly data is always a year or more old, so chapter 9 adds two series that are measured continuously, both public and needing no API key: CO₂ at Mauna Loa (NOAA GML, daily and monthly) and the carbon intensity of Great Britain's electricity (Carbon Intensity API, half-hourly, measured and forecast).

This is where the Go server does something a static site cannot:

| | Self-hosted server | GitHub Pages |
|---|---|---|
| Collecting | `server/live.go` polls the sources on a schedule (grid every 30 min, CO₂ every 6 h) | `preprocessing/fetch_live.py` runs in the Pages workflow, four times a day |
| History | Stored in the data volume (`live.json`), 14 days of grid readings and growing from first start | Whatever the API returns for the last 13 days at build time |
| Reaching the page | `GET /api/live`, plus `GET /api/live/stream` (server-sent events) to push a message when new data arrive | `data/live-snapshot.json`, read when the page loads |
| If a source is down | Keeps the old data, records the failure, the page says "last check failed" | Keeps the previous snapshot for that source |
| Manual refresh | `POST /api/admin/live/refresh` (administrator only) | Re-run the workflow |

The page tries the server first and falls back to the snapshot, so the same chapter works in both places. Settings (all optional): `LIVE_ENABLED` (default `true`), `LIVE_GRID_MINUTES`, `LIVE_CO2_MINUTES`.

The methodology (sources, cleaning, what I did about missing values, limitations) is at the bottom of the site.

## Data

Everything is public and downloaded by a script, nothing is edited by hand.

| Dataset | Used for | Licence |
|---|---|---|
| [CO₂ and Greenhouse Gas Emissions](https://github.com/owid/co2-data), Our World in Data (based on the Global Carbon Budget) | emissions, population, cumulative emissions | CC BY 4.0 |
| [Maddison Project Database 2023](https://www.rug.nl/ggdc/historicaldevelopment/maddison/), included in the OWID file | GDP per person | CC BY 4.0 |
| [ISO 3166 countries with UN M49 regions](https://github.com/lukes/ISO-3166-Countries-with-Regional-Codes) | region of each country, numeric code for the map | CC BY-SA 4.0 |
| [world-atlas](https://github.com/topojson/world-atlas) (Natural Earth 1:110m) | country outlines for the map, installed from npm | public domain |

Download dates and SHA-256 checksums are in `data/raw/SOURCES.json`.

## Folders

```
preprocessing/     Python scripts that turn the raw CSVs into small JSON files
  fetch_data.py      downloads the raw files
  build_dataset.py   cleans and aggregates them
  tests/             unit tests
data/raw/          downloaded CSVs (not committed) and SOURCES.json
web/               the website (Vite + TypeScript + D3)
  public/data/       the JSON files the charts read
  src/charts/        one file per chart (13 charts)
  src/sections/      page sections and chapter text
  src/phases/        the course roadmap: one page per phase (p1 to p5 are the written tasks)
  src/lib/           helpers (data loading, aggregates, formatting, tooltip)
  src/styles/        CSS (base, layout, charts, phases)
docs/              design notes
.github/workflows/ tests and GitHub Pages publishing
```

The data the charts use is in `web/public/data/`: `world.json`, `groups.json`, `panel.json`, `trajectories.json`, plus `insights.json` (every number quoted in the text) and `meta.json` (sources and data-quality counts). About 400 kB in total.

## Run it

You need Python 3.9+ (no packages) and Node 20+.

Preprocessing:

```bash
python preprocessing/fetch_data.py
python preprocessing/build_dataset.py
python -m unittest discover -s preprocessing/tests -t .
```

The JSON files are already committed, so you only need this if you want to rebuild them. The output is the same every time for the same input.

Website:

```bash
cd web
npm ci
npm run dev       # http://localhost:5173
npm run build     # output in web/dist
npm test
```

The built site is plain static files with relative paths, so `web/dist` works on any static host. Pushing to `main` publishes it to GitHub Pages.
