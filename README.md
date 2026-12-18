# The Carbon Ledger

An interactive data story about CO₂ emissions since 1850, made with HTML, CSS, TypeScript and D3.js. It looks at the same question from three sides: who emitted the most in total, who emits the most per person, and who is responsible once you count the goods a country imports.

Live site: https://abolfazlkeshavarz.github.io/co2-story/

Author: Abolfazl

## What's on the page

1. The problem: global emissions over time, with an uncertainty band
2. Who built the stock: stacked area of the biggest emitters, yearly or running total
3. Income vs. emissions per person: animated bubble chart, 1990 to 2022
4. Production vs. consumption: which countries import or export emissions
5. Is the curve bending: per-person trends, pick any country
6. Takeaway

The methodology (sources, cleaning, what I did about missing values, limitations) is at the bottom of the site.

## Data

Everything is public and downloaded by a script, nothing is edited by hand.

| Dataset | Used for | Licence |
|---|---|---|
| [CO₂ and Greenhouse Gas Emissions](https://github.com/owid/co2-data), Our World in Data (based on the Global Carbon Budget) | emissions, population, cumulative emissions | CC BY 4.0 |
| [Maddison Project Database 2023](https://www.rug.nl/ggdc/historicaldevelopment/maddison/), included in the OWID file | GDP per person | CC BY 4.0 |
| [ISO 3166 countries with UN M49 regions](https://github.com/lukes/ISO-3166-Countries-with-Regional-Codes) | region of each country | CC BY-SA 4.0 |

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
  src/charts/        one file per chart
  src/sections/      page sections and text
  src/lib/           helpers (data loading, formatting, tooltip)
  src/styles/        CSS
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
