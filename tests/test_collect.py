import unittest
from datetime import datetime, timezone, timedelta
from collect import growth, duration_seconds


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


if __name__ == "__main__":
    unittest.main()
