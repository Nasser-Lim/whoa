"""Build bounded, attributable evidence for a Qwen trend report."""
from datetime import datetime, timezone
import html
import json
from pathlib import Path
import re

from collect import ROOT, api_key, fetch
from media import save


def clean(text):
    text = html.unescape(re.sub(r"<[^>]+>", " ", text))
    text = re.sub(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}", "[이메일 생략]", text)
    text = re.sub(r"(?<!\d)01[016789][- .]?\d{3,4}[- .]?\d{4}(?!\d)", "[전화번호 생략]", text)
    return " ".join(text.split())


def build(vid):
    key = api_key()
    board = json.loads((ROOT / "docs/data/board.json").read_text(encoding="utf-8"))
    video = next(v for v in board["videos"] if v["id"] == vid)
    base = ROOT / ".private"
    summary = json.loads((base / "mi" / vid / "scene_summary.json").read_text(encoding="utf-8"))
    evidence = []
    def add(id, type, text, **kwargs):
        evidence.append({"id": id, "type": type, "text": text, **kwargs})
    add("metrics", "metric", f"수집 시각 {board['collectedAt']}. 제목 {video['title']}. 채널 {video['channel']}. 게시 시각 {video['publishedAt']}. 길이 {video['durationSeconds']}초. 누적 조회 {video['views']}, 좋아요 {video['likes']}, 댓글 {video['comments']}. mostPopular은 후보 수집 경로이며 인과적 성공 요인의 증거가 아니다.")
    if video.get("viewsPerHour") is not None:
        add("growth", "metric", f"실제 관측 구간 {video['growthWindow']['from']} ~ {video['growthWindow']['to']}에서 시간당 조회 증가 {video['viewsPerHour']}회. 누적 조회수의 관측 차이로 계산한 구간 평균이며 24시간 추세 또는 실시간 속도는 아니다.")
    scenes = summary.get("sceneSummaries", [])
    if not scenes:
        raise ValueError("No MI scene summaries")
    for i, scene in enumerate(scenes):
        text = scene.get("sceneSummary", {}).get("description", "")
        if text:
            add("scene_"+str(scene["scene"]), "mi_scene", clean(text)[:900], startMs=scene["startMs"], endMs=scene["endMs"], sourceVideoId=vid)
    add("mi_scope", "method", f"MI 장면 요약 {len(scenes)}개를 사용한다. MI의 인물 이름·작품 설정·화면 자막 인식은 오류가 있을 수 있어, 공식 제목에서 확인되지 않는 고유명사나 플롯을 단정하지 않는다. 장면별 최대 900자로 제한했으므로 일부 문장은 생략될 수 있다.")

    samples, errors, seen = [], [], set()
    for order in ("relevance", "time"):
        try:
            result = fetch(key, resource="commentThreads", part="snippet", videoId=vid, maxResults=30, order=order, textFormat="plainText")
            chosen = []
            for item in result.get("items", []):
                comment = item["snippet"]["topLevelComment"]
                if comment["id"] in seen:
                    continue
                seen.add(comment["id"])
                snip = comment["snippet"]
                record = {"text": clean(snip.get("textDisplay", "")), "likes": snip.get("likeCount"), "publishedAt": snip.get("publishedAt"), "selection": order}
                samples.append(record)
                if len(chosen) < 4:
                    chosen.append(record)
            for i, record in enumerate(chosen, 1):
                add(f"comment_{order}_{i}", "comment", f"{order} 정렬 표본 댓글: “{record['text'][:200]}” (수집 시 좋아요 {record['likes']}). 표본의 개인 반응이며 전체 시청자를 대표하지 않는다.", sourceVideoId=vid)
        except RuntimeError as error:
            errors.append(str(error))
    save(base / "comments" / (vid+".json"), {"collectedAt": board["collectedAt"], "samples": samples, "errors": errors})
    add("comment_method", "method", f"댓글은 relevance/time 각 최대 30개를 요청해 중복 제거 후 {len(samples)}개를 확보하고 각 정렬 앞부분 최대 4개씩 인용했다. 답글은 수집하지 않았다. 표본 편향·중복 응답이 있어 반응 비율, 전수 빈도, 반응의 원인을 추정할 수 없다. 수집 오류 {len(errors)}건.")

    comparison = []
    try:
        channel = fetch(key, resource="channels", part="contentDetails", id=video["channelId"])["items"][0]
        uploads = channel["contentDetails"]["relatedPlaylists"]["uploads"]
        listing = fetch(key, resource="playlistItems", part="contentDetails", playlistId=uploads, maxResults=30)
        ids = [item["contentDetails"]["videoId"] for item in listing.get("items", []) if item["contentDetails"]["videoId"] != vid]
        if ids:
            candidates = fetch(key, part="snippet,statistics,contentDetails", id=",".join(ids))["items"]
            from collect import duration_seconds
            for candidate in candidates:
                duration = duration_seconds(candidate.get("contentDetails", {}).get("duration", ""))
                if duration and 60 <= duration <= 300:
                    snippet = candidate["snippet"]
                    comparison.append({"id": candidate["id"], "title": snippet["title"], "publishedAt": snippet["publishedAt"], "views": candidate.get("statistics", {}).get("viewCount"), "duration": duration})
                if len(comparison) == 3:
                    break
        for i, candidate in enumerate(comparison, 1):
            add(f"comparison_{i}", "comparison_metadata", f"동일 채널의 최근 업로드 중 길이 60~300초 조건의 참고 영상: {candidate['title']}. 게시 {candidate['publishedAt']}, 길이 {candidate['duration']}초, 누적 조회 {candidate['views']}. 영상 내용·동일 경과시간 성과는 분석하지 않았고 매칭된 대조군이 아니다.", sourceVideoId=candidate["id"])
    except (RuntimeError, KeyError, IndexError):
        pass
    save(base / "comparisons" / (vid+".json"), comparison)
    add("limitations", "method", "조회수는 노출·재생 등의 결과 지표다. 시청 유지율, 공유·저장, 광고 집행, 추천 알고리즘 유입, 외부 링크 유입, 팬덤 규모와 제작사의 마케팅 노출량은 확보하지 못했다. 브랜드·시리즈·개봉 시기 영향과 영상 편집 자체의 영향을 분리할 수 없다. 제목·썸네일을 직접 실험하지 않았다. 인과적 성공 요인을 확정하지 말고 인기 요인별 경쟁 설명과 반증할 수 있는 관측을 제시하라.")
    output = {"videoId": vid, "snapshotAt": board["collectedAt"], "evidence": evidence}
    from research_evidence import enrich
    output = enrich(output, video, samples)
    from analyze import validate_evidence
    validate_evidence(output, 24000)
    save(base / "evidence" / (vid+".json"), output)
    print(f"Evidence ready: {vid}, scenes={len(scenes)}, comments={len(samples)}, references={len(comparison)}", flush=True)
    return output


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("video_id")
    args = parser.parse_args()
    build(args.video_id)
