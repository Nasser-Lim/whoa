"""Download an authorized source, analyze in a separate Whoa NCP project, cache privately."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def analyze_video(vid, language="KO"):
    import re
    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", vid):
        raise ValueError("Invalid YouTube video ID")
    from analyze import settings
    settings()  # Refuse to start paid MI work if the requested Qwen setup is incomplete.
    from ncp_client import MaiuClient, MaiuError
    import yt_dlp
    import boto3
    from botocore.config import Config as BotoConfig
    from boto3.s3.transfer import TransferConfig

    private = ROOT / ".private"
    media = private / "media"
    media.mkdir(parents=True, exist_ok=True)
    out = private / "mi" / vid
    out.mkdir(parents=True, exist_ok=True)
    state_path = out / "state.json"
    state = json.loads(state_path.read_text(encoding="utf-8")) if state_path.exists() else {}
    c = MaiuClient(os.environ.get("NCP_ACCESS_KEY", ""), os.environ.get("NCP_SECRET_KEY", ""), os.environ.get("NCP_MI_WORKSPACE", "sbs-poc-2026"), max_retries=2)
    if "projectId" not in state:
        state["projectId"] = c.ensure_project("Whoa")
        save(state_path, state)
    pid = state["projectId"]
    video = media / (vid + ".mp4")
    ffmpeg = os.environ.get("FFMPEG_PATH") or shutil.which("ffmpeg")
    if not ffmpeg:
        raise ValueError("FFMPEG_PATH is required")
    if not video.exists():
        opts = {"format": "bestvideo[height<=720][vcodec^=avc1]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]", "merge_output_format": "mp4", "ffmpeg_location": str(Path(ffmpeg).parent), "outtmpl": str(media / (vid + ".%(ext)s")), "noprogress": True, "socket_timeout": 30, "writeinfojson": True}
        if os.environ.get("NODE_PATH"):
            opts["js_runtimes"] = {"node": {"path": os.environ["NODE_PATH"]}}
        with yt_dlp.YoutubeDL(opts) as ydl:
            ydl.download(["https://www.youtube.com/watch?v=" + vid])
    proxy = media / (vid + "-proxy.mp4")
    if not proxy.exists():
        subprocess.run([ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", str(video), "-map", "0:v:0", "-map", "0:a:0?", "-vf", "scale=-2:720", "-c:v", "libx264", "-preset", "veryfast", "-b:v", "2M", "-c:a", "aac", "-movflags", "+faststart", str(proxy)], check=True)
    if "assetId" not in state:
        bucket = os.environ.get("NCP_MI_BUCKET", "sbs-bucket-2026")
        key = "whoa/" + vid + ".mp4"
        s3 = boto3.client("s3", endpoint_url=os.environ.get("NCP_OBJECT_STORAGE_ENDPOINT", "https://kr.object.ncloudstorage.com"), region_name="kr-standard", aws_access_key_id=os.environ["NCP_ACCESS_KEY"], aws_secret_access_key=os.environ["NCP_SECRET_KEY"], config=BotoConfig(request_checksum_calculation="when_required", response_checksum_validation="when_required"))
        s3.upload_file(str(proxy), bucket, key, Config=TransferConfig(multipart_chunksize=64 * 1024 * 1024))
        state["assetId"] = c.import_asset(pid, bucket, key)
        save(state_path, state)
    aid = state["assetId"]
    c.poll(lambda: c.import_status(pid, aid), {"COMPLETED"}, {"FAILED", "FILE_NOT_EXIST", "INVALID_METADATA"}, key="uploadStatus", interval=10, timeout_min=10, label="Import")
    if not (out / "index.json").exists():
        status = c.index_status(pid, aid).get("status")
        if status not in {"ANALYZE_COMPLETED", "WAIT_ANALYZE", "ANALYZING", "ANALYZE_REQUEST", "ANALYZE_RUNNING", "ANALYZE_IN_PROGRESS"}:
            c.request_index(pid, aid, person_count=0, scene_range="SHORT", source_language=language, detect_audio_effects=True)
        c.poll(lambda: c.index_status(pid, aid), {"ANALYZE_COMPLETED"}, {"ANALYZE_FAIL", "ANALYZE_CANCEL"}, interval=15, timeout_min=45, label="Index")
        save(out / "index.json", c.get_index(pid, aid))
    if not (out / "scene_summary.json").exists():
        try:
            status = c.scene_summary_status(pid, aid).get("status")
        except MaiuError as error:
            if error.status != 404:
                raise
            status = None  # A new asset has no summary resource until requested.
        if status not in {"SUMMARIZE_COMPLETED", "WAIT_SUMMARIZE", "SUMMARIZING", "SUMMARIZE_REQUEST", "SUMMARIZE_RUNNING", "SUMMARIZE_IN_PROGRESS"}:
            c.request_scene_summary(pid, aid, locale="ko-KR")
        c.poll(lambda: c.scene_summary_status(pid, aid), {"SUMMARIZE_COMPLETED"}, {"SUMMARIZE_FAIL", "SUMMARIZE_CANCELED"}, interval=15, timeout_min=45, label="Summary")
        save(out / "scene_summary.json", c.get_scene_summary(pid, aid))
    state["completedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    save(state_path, state)
    print("MI COMPLETE", vid, "project", pid, "asset", aid, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("video_id")
    parser.add_argument("--language", default="KO", choices=["KO", "EN", "ENKO"])
    args = parser.parse_args()
    # Credentials live only in the local .env; never serialize environment values.
    from analyze import ROOT as _ROOT
    for line in (_ROOT / ".env").read_text(encoding="utf-8-sig").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    analyze_video(args.video_id, args.language)
