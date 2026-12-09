import unittest
from datetime import datetime, timezone, timedelta
from collect import growth, duration_seconds, preserve_analysis


class MetricsTest(unittest.TestCase):
    def test_growth_uses_actual_elapsed_time(self):
        now = datetime(2026, 12, 9, tzinfo=timezone.utc)
        self.assertEqual(growth(((now-timedelta(hours=2)).isoformat(), 100), 500, now), (200.0, "measured"))

    def test_missing_short_interval_and_correction(self):
        now = datetime(2026, 12, 9, tzinfo=timezone.utc)
        old = (now - timedelta(hours=1)).isoformat()
        self.assertEqual(growth(None, 500, now), (None, "collecting"))
        self.assertEqual(growth((old, None), 500, now), (None, "collecting"))
        self.assertEqual(growth((now.isoformat(), 100), 500, now), (None, "collecting"))
        self.assertEqual(growth((old, 700), 500, now), (None, "corrected"))

    def test_duration(self):
        self.assertEqual(duration_seconds("PT3M5S"), 185)
        self.assertEqual(duration_seconds("PT1H"), 3600)
        self.assertIsNone(duration_seconds("unknown"))

    def test_refresh_preserves_only_reviewed_analysis(self):
        row = {"miStatus": "pending", "analysis": None}
        preserve_analysis(row, {"miStatus": "complete", "analysis": {"hypothesis": "draft"}})
        self.assertEqual(row["miStatus"], "pending")
        preserve_analysis(row, {"miStatus": "complete", "analysis": {"hypothesis": "reviewed"}, "reviewedAt": "2026-12-09", "secret": "not exported"})
        self.assertEqual(row["analysis"]["hypothesis"], "reviewed")
        self.assertNotIn("secret", row)


if __name__ == "__main__":
    unittest.main()
