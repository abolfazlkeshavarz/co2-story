import json
import unittest
from datetime import datetime, timezone

from preprocessing import fetch_live as fl

MONTHLY = """# comment
1958   3    1958.2027      315.71      314.44     -1     -9.99     -0.99
1958   6    1958.4548      -99.99      315.15     -1     -9.99     -0.99
2026  11    2026.8750      429.18      431.13     25      0.55      0.21
"""
DAILY = """# comment
 2026  12  17  2026.9589    430.78
 2026  12  18  2026.9616    -999.99
 2026  12  19  2026.9644    430.57
"""
GRID = json.dumps({"data": [
    {"from": "2026-12-19T00:30Z", "to": "x", "intensity": {"forecast": 130, "actual": None, "index": "moderate"}},
    {"from": "2026-12-19T00:00Z", "to": "x", "intensity": {"forecast": 126, "actual": 43, "index": "low"}},
]})
NOW = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)


class ParseTests(unittest.TestCase):
    def test_monthly_drops_missing_months(self):
        rows = fl.parse_monthly(MONTHLY)
        self.assertEqual([r["d"] for r in rows], ["1958-03", "2026-11"])
        self.assertEqual(rows[1], {"d": "2026-11", "avg": 429.18, "trend": 431.13})

    def test_daily_drops_sentinels(self):
        self.assertEqual(fl.parse_daily(DAILY), [{"d": "2026-12-17", "ppm": 430.78}, {"d": "2026-12-19", "ppm": 430.57}])

    def test_grid_sorted_and_nulls_kept(self):
        pts = fl.parse_grid(GRID)
        self.assertEqual([p["t"] for p in pts], ["2026-12-19T00:00Z", "2026-12-19T00:30Z"])
        self.assertIsNone(pts[1]["actual"])

    def test_empty_answers_are_errors(self):
        with self.assertRaises(ValueError):
            fl.parse_daily("# nothing\n")
        with self.assertRaises(ValueError):
            fl.parse_grid("{}")


class BuildTests(unittest.TestCase):
    def test_failed_source_keeps_previous_data(self):
        ok = {"source": "s", "region": "r", "points": [{"t": "2026-12-19T00:00Z", "actual": 1, "forecast": 2, "index": "low"}]}
        previous = {"grid": ok, "status": {"grid": {"updated": "2026-12-19T00:00:00Z"}}}

        def boom():
            raise OSError("down")

        snap = fl.build(previous, NOW, {"co2": lambda: {"source": "n", "monthly": [], "daily": []}, "grid": boom})
        self.assertEqual(snap["mode"], "snapshot")
        self.assertEqual(snap["grid"], ok)
        self.assertFalse(snap["status"]["grid"]["ok"])
        self.assertEqual(snap["status"]["grid"]["updated"], "2026-12-19T00:00:00Z")
        self.assertTrue(snap["status"]["co2"]["ok"])


if __name__ == "__main__":
    unittest.main()
