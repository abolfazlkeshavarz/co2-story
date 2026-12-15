#!/usr/bin/env python3
"""Download the raw source files into data/raw/ and record their checksums.

Run from the repository root:

    python preprocessing/fetch_data.py

Only the Python standard library is used. The checksums and retrieval date are
written to data/raw/SOURCES.json, which is committed so a reader can verify
that a re-download matches what the published figures were built from.
"""
from __future__ import annotations

import hashlib
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"

SOURCES = [
    {
        "file": "owid-co2-data.csv",
        "title": "CO2 and Greenhouse Gas Emissions (Our World in Data)",
        "url": "https://raw.githubusercontent.com/owid/co2-data/master/owid-co2-data.csv",
        "home": "https://github.com/owid/co2-data",
        "licence": "CC BY 4.0",
        "origin": "Global Carbon Budget (Global Carbon Project); Maddison Project Database 2023 (GDP)",
    },
    {
        "file": "owid-co2-codebook.csv",
        "title": "Codebook for the OWID CO2 dataset",
        "url": "https://raw.githubusercontent.com/owid/co2-data/master/owid-co2-codebook.csv",
        "home": "https://github.com/owid/co2-data",
        "licence": "CC BY 4.0",
        "origin": "Our World in Data",
    },
    {
        "file": "un-regions.csv",
        "title": "ISO 3166 country codes with UN M49 regions",
        "url": "https://raw.githubusercontent.com/lukes/ISO-3166-Countries-with-Regional-Codes/master/all/all.csv",
        "home": "https://github.com/lukes/ISO-3166-Countries-with-Regional-Codes",
        "licence": "CC BY-SA 4.0",
        "origin": "ISO 3166 / United Nations Statistics Division (M49)",
    },
]


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> int:
    RAW.mkdir(parents=True, exist_ok=True)
    records = []
    for src in SOURCES:
        target = RAW / src["file"]
        print(f"downloading {src['url']}")
        request = urllib.request.Request(src["url"], headers={"User-Agent": "carbon-ledger-preprocessing"})
        with urllib.request.urlopen(request, timeout=120) as response:
            target.write_bytes(response.read())
        record = dict(src)
        record["bytes"] = target.stat().st_size
        record["sha256"] = sha256_of(target)
        record["retrieved"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        records.append(record)
        print(f"  saved {target.relative_to(ROOT)}  {record['bytes']:,} bytes  sha256={record['sha256'][:12]}...")
    with (RAW / "SOURCES.json").open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(json.dumps(records, indent=2) + "\n")
    print("wrote data/raw/SOURCES.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())
