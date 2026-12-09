import unittest
from unittest.mock import patch
import analyze


class QwenTest(unittest.TestCase):
    def test_unconfirmed_free_quota_blocks_network(self):
        with patch.dict(analyze.os.environ, {"QWEN_MODEL": "qwen4-max", "QWEN_FREE_QUOTA_ONLY_CONFIRMED_FOR": ""}), patch("urllib.request.build_opener") as opener:
            with self.assertRaisesRegex(ValueError, "Stop-on-Exhaust"):
                analyze.analyze({})
            opener.assert_not_called()

    def test_model_change_requires_new_confirmation(self):
        with patch.dict(analyze.os.environ, {"QWEN_MODEL": "qwen-new", "QWEN_FREE_QUOTA_ONLY_CONFIRMED_FOR": "qwen4-max"}):
            with self.assertRaisesRegex(ValueError, "Stop-on-Exhaust"):
                analyze.settings()

    def test_no_scene_means_no_narrative(self):
        with self.assertRaisesRegex(ValueError, "MI"):
            analyze.validate_evidence({"videoId": "abcdefghijk", "evidence": [{"id": "m1", "type": "metric", "text": "조회수 100"}]}, 24000)

    def test_invalid_citation_is_rejected(self):
        report = {k: "분석 [invented]" for k in ("observation", "hypothesis", "comparison", "limitations")}
        report["evidenceIds"] = ["scene1"]
        with self.assertRaisesRegex(ValueError, "인용"):
            analyze.validate_report(report, {"scene1"})

    def test_valid_draft_is_allowlisted(self):
        report = {k: "근거 [scene1]" for k in ("observation", "hypothesis", "comparison", "limitations")}
        report.update(evidenceIds=["scene1"], unwanted="not public")
        self.assertNotIn("unwanted", analyze.validate_report(report, {"scene1"}))


if __name__ == "__main__":
    unittest.main()
