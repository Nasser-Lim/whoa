# Whoa!

YouTube trends, explained with evidence.

- Web board: https://nasser-lim.github.io/whoa/
- GCP display name: **Whoa**
- GCP project ID: `trendlens-yt-20261209` (immutable ID created under the initial working name)
- Frontend: plain HTML/CSS/JavaScript, GitHub Pages `main:/docs`
- Collector: Python 3.11+, standard library only

## Collect public candidates

Create `.env` from `.env.example` locally and set `YOUTUBE_API_KEY`. The key must be restricted to `youtube.googleapis.com`. Never commit `.env` or `.private/`.

```powershell
python collect.py --region KR --count 24
# Or collect up to 50 registered video IDs:
python collect.py --ids VIDEO_ID_001
python -m http.server 8080 --directory docs --bind 127.0.0.1
```

Commit only the reviewed, public `docs/data/board.json` result to publish an update. The refresh button reloads that published snapshot; it does not run the collector. There is no scheduled collection job yet.

The collector stores a private rolling 30-day SQLite observation history. It exports a public field allowlist. Missing statistics remain null. Growth requires observations at least 15 minutes apart, and decreasing counters are treated as corrections. `mostPopular` is a candidate source, not an exhaustive ranking of all trending content. Duration <= 180 seconds does not establish that a video is a Short.

## Analysis pipeline

1. Discover candidate URLs and observe public metrics.
2. Select candidates and comparable ordinary videos.
3. Obtain an authorized media source for NAVER Media Intelligence.
4. Analyze scenes, speech and narrative structure with MI.
5. Review observations, hypotheses, comparison evidence and limitations.
6. Export only approved public analysis fields to the board.

This first board publishes real YouTube metadata. MI video analysis, comment analysis, matched comparisons and a report generation pipeline are pending. No popular-video cause is inferred from a title or view count. The UI renders `miStatus: complete` plus `analysis.observation`, `hypothesis`, `comparison`, `limitations` when reviewed results are supplied.

The old SBS PoC is independent and its media, credentials and raw results must not be added to this public repository.

## Verification

```powershell
python -m unittest discover -s tests
```
