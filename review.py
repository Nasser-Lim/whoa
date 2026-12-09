"""Publish one explicitly reviewed draft using a public evidence allowlist."""
import argparse
from datetime import datetime, timezone
import json
import re

from collect import ROOT
from analyze import validate_report
from media import save


def approve(vid):
    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", vid):
        raise ValueError("Invalid video ID")
    evidence = json.loads((ROOT / ".private/evidence" / (vid + ".json")).read_text(encoding="utf-8"))
    report_path = ROOT / ".private/reports" / (vid + ".json")
    report = json.loads(report_path.read_text(encoding="utf-8"))
    if report["videoId"] != vid or evidence["videoId"] != vid:
        raise ValueError("Video ID mismatch")
    analysis = validate_report(report["analysis"], {x["id"] for x in evidence["evidence"]})
    path = ROOT / "docs/data/board.json"
    board = json.loads(path.read_text(encoding="utf-8"))
    video = next(v for v in board["videos"] if v["id"] == vid)
    public_evidence = [{k: x[k] for k in ("id", "type", "text", "startMs", "endMs", "sourceVideoId") if k in x} for x in evidence["evidence"]]
    now = datetime.now(timezone.utc).isoformat()
    video.update(miStatus="complete", analysis=analysis, evidence=public_evidence,
                 analysisModel=report["model"], analyzedAt=report.get("generatedAt", now), reviewedAt=now,
                 analysisSnapshotAt=evidence["snapshotAt"])
    save(path, board)
    report.update(needsReview=False, reviewedAt=now)
    save(report_path, report)
    print("Reviewed report added to local public board:", vid)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("video_id")
    parser.add_argument("--approve", action="store_true", required=True, help="Confirm that scene accuracy, citations and uncertainty were reviewed")
    args = parser.parse_args()
    approve(args.video_id)
