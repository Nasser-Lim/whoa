import unittest
from unittest.mock import patch, MagicMock
import json
from pathlib import Path
import tempfile
import urllib.error
import analyze


def research_report():
    report = {k: "관찰 [scene1]" for k in ("observation", "hypothesis", "comparison", "limitations")}
    report.update(evidenceIds=["scene1"], researchVersion=2, verdict="가설 [scene1]", mechanisms=[{k: ("curiosity" if k == "theory" else "내용 [scene1]") for k in analyze.MECHANISM_FIELDS} for _ in range(3)])
    return report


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

    def test_qwen_call_is_bounded_and_does_not_publish(self):
        evidence = {"videoId": "abcdefghijk", "evidence": [{"id": "scene1", "type": "mi_scene", "text": "A family scene"}]}
        report = research_report()
        raw = {"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(report)}}], "usage": {"total_tokens": 200}}
        opener = MagicMock()
        opener.open.return_value.__enter__.return_value.read.return_value = json.dumps(raw).encode()
        cfg = {"maxEvidenceCharacters": 24000, "maxOutputTokens": 3000, "enableThinking": False}
        with tempfile.TemporaryDirectory() as tmp, patch.object(analyze, "ROOT", Path(tmp)), patch.object(analyze, "settings", return_value=(cfg, "qwen4-max", "test-key", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1")), patch("urllib.request.build_opener", return_value=opener):
            method_path=Path(tmp)/"docs/data/research.json"
            method_path.parent.mkdir(parents=True)
            method_path.write_text('{"theories": []}', encoding="utf-8")
            result = analyze.analyze(evidence)
            request = opener.open.call_args.args[0]
            body = json.loads(request.data)
            self.assertFalse(body["enable_thinking"])
            self.assertEqual(body["max_tokens"], 3000)
            self.assertTrue(result["needsReview"])
            self.assertFalse((Path(tmp) / "docs/data/board.json").exists())
            self.assertNotIn("test-key", (Path(tmp) / ".private/llm_calls.jsonl").read_text())

    def test_forbidden_response_does_not_retry_or_fallback(self):
        evidence = {"videoId": "abcdefghijk", "evidence": [{"id": "scene1", "type": "mi_scene", "text": "Scene"}]}
        cfg = {"maxEvidenceCharacters": 24000, "maxOutputTokens": 3000}
        opener = MagicMock()
        opener.open.side_effect = urllib.error.HTTPError("https://example.test", 403, "Forbidden", {}, None)
        with patch.object(analyze, "settings", return_value=(cfg, "qwen4-max", "test-key", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1")), patch("urllib.request.build_opener", return_value=opener):
            with self.assertRaisesRegex(RuntimeError, "403"):
                analyze.analyze(evidence)
            self.assertEqual(opener.open.call_count, 1)

    def test_mechanism_requires_alternative_and_real_citation(self):
        report=research_report()
        report['mechanisms'][0]['alternative']=''
        with self.assertRaisesRegex(ValueError,'반증'):
            analyze.validate_report(report,{'scene1'},require_research=True)
        report=research_report()
        report['mechanisms'][0]['support']='claim [fake_scene]'
        with self.assertRaisesRegex(ValueError,'인용'):
            analyze.validate_report(report,{'scene1'},require_research=True)

    def test_citations_are_derived_from_validated_body(self):
        report=research_report()
        report['mechanisms'][0]['support']='evidence [scene2]'
        checked=analyze.validate_report(report,{'scene1','scene2'},require_research=True)
        self.assertEqual(checked['evidenceIds'],['scene1','scene2'])

    def test_new_calls_require_research_schema(self):
        report={k:'legacy [scene1]' for k in ('observation','hypothesis','comparison','limitations')}
        report['evidenceIds']=['scene1']
        with self.assertRaisesRegex(ValueError,'v2'):
            analyze.validate_report(report,{'scene1'},require_research=True)


if __name__ == "__main__":
    unittest.main()
