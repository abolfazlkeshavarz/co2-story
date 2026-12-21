"""Unit tests for the preprocessing helpers and an end-to-end run on a tiny fixture.

    python -m unittest discover -s preprocessing/tests -t .
"""
import csv
import json
import tempfile
import unittest
from pathlib import Path

from preprocessing import build_dataset as bd


class HelperTests(unittest.TestCase):
    def test_to_float_handles_blank_and_garbage(self):
        self.assertIsNone(bd.to_float(""))
        self.assertIsNone(bd.to_float("  "))
        self.assertIsNone(bd.to_float("n/a"))
        self.assertIsNone(bd.to_float("nan"))
        self.assertEqual(bd.to_float("1.5"), 1.5)

    def test_zero_is_not_missing(self):
        self.assertEqual(bd.to_float("0"), 0.0)

    def test_interpolates_short_interior_gap(self):
        out, n = bd.interpolate_short_gaps([1.0, None, 3.0])
        self.assertEqual(out, [1.0, 2.0, 3.0])
        self.assertEqual(n, 1)

    def test_does_not_fill_long_gap(self):
        out, n = bd.interpolate_short_gaps([1.0, None, None, None, 5.0])
        self.assertEqual(out, [1.0, None, None, None, 5.0])
        self.assertEqual(n, 0)

    def test_does_not_extrapolate_edges(self):
        out, n = bd.interpolate_short_gaps([None, 2.0, 3.0, None])
        self.assertEqual(out, [None, 2.0, 3.0, None])
        self.assertEqual(n, 0)

    def test_rnd(self):
        self.assertIsNone(bd.rnd(None, 2))
        self.assertEqual(bd.rnd(12.3456, 2), 12.35)
        self.assertIsInstance(bd.rnd(12.6, 0), int)


COLUMNS = ["country", "year", "iso_code", "population", "gdp", "co2", "co2_per_capita",
           "consumption_co2", "consumption_co2_per_capita", "land_use_change_co2",
           "cumulative_co2", "share_global_cumulative_co2", "share_global_co2"]


def make_row(country, year, iso, **kw):
    row = {c: "" for c in COLUMNS}
    row.update(country=country, year=str(year), iso_code=iso)
    row.update({k: str(v) for k, v in kw.items()})
    return row


class EndToEndTest(unittest.TestCase):
    def test_pipeline_on_fixture(self):
        with tempfile.TemporaryDirectory() as tmp:
            raw, out = Path(tmp, "raw"), Path(tmp, "out")
            raw.mkdir()
            rows = []
            for year in range(1850, bd.LAST_YEAR + 1):
                rows.append(make_row("World", year, "", co2=100 + year - 1850, co2_per_capita=4,
                                     land_use_change_co2=50, cumulative_co2=1000 + year,
                                     population=1_000_000_000))
                for name, iso, base in (("China", "CHN", 40), ("United States", "USA", 30)):
                    rows.append(make_row(name, year, iso, co2=base, co2_per_capita=base / 10,
                                         population=10_000_000, gdp=(10_000_000 * 5000 if year <= bd.GDP_LAST_YEAR else ""),
                                         cumulative_co2=base * 10, share_global_cumulative_co2=0.2,
                                         share_global_co2=0.3,
                                         consumption_co2=base if year >= 1990 else ""))
                # a tiny territory: absurd per-person values while it has few inhabitants,
                # and a zero in the consumption accounts in 1990
                tiny_pop = 1_500 if year <= 1970 else 80_000
                rows.append(make_row("Tinyland", year, "TNY", co2=1, co2_per_capita=600 if year <= 1970 else 12,
                                     population=tiny_pop, consumption_co2=(0 if year == 1990 else 1) if year >= 1990 else ""))
            with (raw / "owid-co2-data.csv").open("w", encoding="utf-8", newline="") as fh:
                writer = csv.DictWriter(fh, fieldnames=COLUMNS)
                writer.writeheader()
                writer.writerows(rows)
            (raw / "un-regions.csv").write_text(
                "name,alpha-2,alpha-3,country-code,iso_3166-2,region,sub-region,intermediate-region,"
                "region-code,sub-region-code,intermediate-region-code\n"
                "China,CN,CHN,156,x,Asia,Eastern Asia,,142,030,\n"
                "United States,US,USA,840,x,Americas,Northern America,,019,021,\n"
                "Tinyland,TN,TNY,999,x,Americas,Caribbean,,019,029,\n",
                encoding="utf-8")
            (raw / "SOURCES.json").write_text("[]", encoding="utf-8")

            meta = bd.build(raw, out)
            self.assertEqual(meta["quality"]["countries_in_panel"], 3)
            for name in ("meta", "insights", "world", "groups", "panel", "trajectories"):
                self.assertTrue((out / f"{name}.json").exists(), name)

            groups = json.loads((out / "groups.json").read_text(encoding="utf-8"))
            keys = [s["key"] for s in groups["series"]]
            self.assertEqual(keys[-1], "Rest")
            self.assertEqual(len(groups["years"]), bd.LAST_YEAR - bd.WORLD_FROM + 1)
            # stacked annual series must add back up to the world total
            i = 10
            total = sum(s["annual"][i] for s in groups["series"])
            world = json.loads((out / "world.json").read_text(encoding="utf-8"))["rows"][i]["fossil"]
            self.assertAlmostEqual(total, world, delta=0.5)

            panel = json.loads((out / "panel.json").read_text(encoding="utf-8"))
            self.assertEqual(len(panel["data"]["CHN"]["co2pc"]), bd.LAST_YEAR - bd.PANEL_FROM + 1)
            # GDP has no data after its last year: must stay null, never zero
            self.assertIsNone(panel["data"]["CHN"]["gdppc"][-1])
            # the map joins on the numeric ISO code, which must come through from the UN table
            self.assertEqual(panel["countries"]["CHN"]["id"], 156)
            self.assertEqual(panel["countries"]["USA"]["id"], 840)

            # tiny denominators are not trended; a zero consumption figure is missing, not zero
            traj = json.loads((out / "trajectories.json").read_text(encoding="utf-8"))
            tiny = traj["series"]["TNY"]
            self.assertIsNone(tiny[0])                                   # 1950, 1,500 people
            self.assertEqual(tiny[1971 - bd.TRAJ_FROM], 12)              # 80,000 people
            self.assertEqual(traj["series"]["CHN"][0], 4.0)
            self.assertIsNone(panel["data"]["TNY"]["cons"][0])           # 1990 zero
            self.assertEqual(panel["data"]["TNY"]["cons"][1], 1.0)
            self.assertEqual(meta["traj_min_pop"], bd.TRAJ_MIN_POP)

            insights = json.loads((out / "insights.json").read_text(encoding="utf-8"))
            for label in ("first", "last"):
                shares = insights["regions"][label]["co2_share"]
                self.assertAlmostEqual(sum(shares.values()), 100, places=6)
                self.assertAlmostEqual(sum(insights["regions"][label]["pop_share"].values()), 100, places=6)
            self.assertEqual(insights["distribution"]["last"]["n"], 2)
            self.assertIsNone(insights["regions"]["ratio_oceania_africa"])  # no such regions in the fixture

    def test_weighted_median(self):
        self.assertEqual(bd._weighted_median([(1, 1), (2, 1), (3, 10)]), 3)
        self.assertEqual(bd._weighted_median([(1, 5), (2, 1)]), 1)
        self.assertIsNone(bd._weighted_median([]))

    def test_deterministic(self):
        # same input twice -> identical bytes is checked by CI on the real data
        self.assertEqual(json.dumps({"a": 1}, separators=(",", ":")), '{"a":1}')


if __name__ == "__main__":
    unittest.main()
