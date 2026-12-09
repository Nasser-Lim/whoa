"""Collect public YouTube metadata locally; export an explicit public allowlist.

No dependencies. API keys are sent in headers and never exported to Pages.
"""
import argparse
from datetime import datetime, timezone, timedelta
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent


def api_key():
    value = os.environ.get("YOUTUBE_API_KEY")
    if not value and (ROOT / ".env").exists():
        for line in (ROOT / ".env").read_text(encoding="utf-8-sig").splitlines():
            if line.startswith("YOUTUBE_API_KEY="):
                value = line.split("=", 1)[1].strip()
    if not value or value == "replace-locally":
        raise ValueError("YOUTUBE_API_KEY를 환경변수 또는 .env에 설정하세요.")
    return value


def fetch(key, resource="videos", **params):
    if resource not in {"videos", "channels", "playlistItems", "commentThreads", "search"}:
        raise ValueError("Unsupported YouTube resource")
    url = "https://www.googleapis.com/youtube/v3/" + resource + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"X-Goog-Api-Key": key})
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        try:
            error = json.loads(exc.read()).get("error", {})
            reasons = [item.get("reason", "unknown") for item in error.get("errors", [])]
        except (ValueError, AttributeError):
            reasons = ["unknown"]
        raise RuntimeError(f"YouTube API HTTP {exc.code}: {', '.join(reasons)}") from None
    except urllib.error.URLError:
        raise RuntimeError("YouTube API 네트워크 연결 실패") from None


def duration_seconds(value):
    match = re.fullmatch(r"P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", value)
    if not match:
        return None
    days, hours, minutes, seconds = (int(v or 0) for v in match.groups())
    return days * 86400 + hours * 3600 + minutes * 60 + seconds


def growth(previous, current, now):
    if not previous or previous[1] is None or current is None:
        return None, "collecting"
    hours = (now - datetime.fromisoformat(previous[0])).total_seconds() / 3600
    if hours < 0.25:
        return None, "collecting"
    if current < previous[1]:
        return None, "corrected"
    return round((current - previous[1]) / hours, 1), "measured"


def collect(region="KR", count=24, ids=None):
    key = api_key()
    params = {"part": "snippet,contentDetails,statistics"}
    params.update({"id": ",".join(ids)} if ids else {"chart": "mostPopular", "regionCode": region, "maxResults": count})
    payload = fetch(key, **params)
    now = datetime.now(timezone.utc)
    stamp = now.isoformat()
    private = ROOT / ".private"
    private.mkdir(exist_ok=True)
    dest = ROOT / "docs" / "data" / "board.json"
    previous_board = json.loads(dest.read_text(encoding="utf-8")) if dest.exists() else {}
    old_videos = {v["id"]: v for v in previous_board.get("videos", [])}
    rows = []
    with sqlite3.connect(private / "metrics.sqlite") as db:
        db.execute("CREATE TABLE IF NOT EXISTS snapshots (video_id TEXT, at TEXT, views INTEGER, PRIMARY KEY(video_id, at))")
        # Keep a bounded rolling history; old points must not remain indefinitely.
        db.execute("DELETE FROM snapshots WHERE at < ?", ((now - timedelta(days=30)).isoformat(),))
        for rank, video in enumerate(payload.get("items", []), 1):
            vid = video["id"]
            if not re.fullmatch(r"[A-Za-z0-9_-]{11}", vid):
                continue
            snippet = video["snippet"]
            stats = video.get("statistics", {})
            views = int(stats["viewCount"]) if "viewCount" in stats else None
            previous = db.execute("SELECT at, views FROM snapshots WHERE video_id=? AND at<=? ORDER BY at DESC LIMIT 1", (vid, (now - timedelta(minutes=15)).isoformat())).fetchone()
            vph, status = growth(previous, views, now)
            db.execute("INSERT INTO snapshots VALUES (?, ?, ?)", (vid, stamp, views))
            thumbs = snippet.get("thumbnails", {})
            thumbnail = (thumbs.get("medium") or thumbs.get("default") or {}).get("url", "")
            if not thumbnail.startswith("https://i.ytimg.com/"):
                thumbnail = ""
            row = {
                "id": vid, "rank": rank, "title": snippet["title"],
                "channel": snippet["channelTitle"], "channelId": snippet["channelId"], "publishedAt": snippet["publishedAt"],
                "thumbnail": thumbnail, "durationSeconds": duration_seconds(video.get("contentDetails", {}).get("duration", "")),
                "views": views, "likes": int(stats["likeCount"]) if "likeCount" in stats else None,
                "comments": int(stats["commentCount"]) if "commentCount" in stats else None,
                "viewsPerHour": vph, "growthStatus": status,
                "growthWindow": {"from": previous[0], "to": stamp} if vph is not None else None,
                "miStatus": "pending",
                "source": "registered" if ids else "mostPopular", "analysis": None,
            }
            preserve_analysis(row, old_videos.get(vid))
            rows.append(row)
    output = {"schemaVersion": 1, "name": "Whoa", "region": region, "collectedAt": stamp,
              "source": "registered" if ids else "YouTube Data API · mostPopular",
              "videos": rows}
    dest.parent.mkdir(parents=True, exist_ok=True)
    temp = dest.with_suffix(".tmp")
    temp.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(dest)
    print(f"Whoa: {len(rows)}개 영상 공개 지표 저장 완료. MI 분석은 대기 상태입니다.")


def preserve_analysis(row, old):
    """A metric refresh must not erase a reviewed report or publish a private draft."""
    if old and old.get("miStatus") == "complete" and old.get("analysis") and old.get("reviewedAt"):
        for key in ("miStatus", "analysis", "evidence", "analysisModel", "analyzedAt", "reviewedAt", "analysisSnapshotAt", "comparisonStudy"):
            if key in old:
                row[key] = old[key]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--region", default="KR", choices=["KR", "US", "JP", "GB"])
    parser.add_argument("--count", type=int, choices=range(1, 51), default=24, metavar="1..50")
    parser.add_argument("--ids", nargs="+", help="등록한 YouTube 영상 ID (최대 50개)")
    args = parser.parse_args()
    if args.ids and (len(args.ids) > 50 or any(not re.fullmatch(r"[A-Za-z0-9_-]{11}", vid) for vid in args.ids)):
        parser.error("--ids에는 유효한 영상 ID를 최대 50개 입력하세요.")
    try:
        collect(args.region, args.count, args.ids)
    except (ValueError, RuntimeError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
