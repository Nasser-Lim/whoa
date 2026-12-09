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
5. Generate a private Qwen draft and review observations, hypotheses, comparison evidence and limitations.
6. Export only approved public analysis fields to the board.

This first board publishes real YouTube metadata. Automated MI video analysis, comment analysis and matched comparisons are pending. No popular-video cause is inferred from a title or view count. The UI renders `miStatus: complete` plus `analysis.observation`, `hypothesis`, `comparison`, `limitations` when reviewed results are supplied.

## Qwen analysis drafts

Selected provider: **Alibaba Cloud Model Studio**, model **qwen4-max**, using the account's free quota. This is a metered model with a limited free allocation, not an unlimited free service.

Before any live request:

1. Enable **Stop-on-Exhaust / Free Quota Only** for this exact model in the Model Studio console. Confirm remaining quota and expiration there. Quota is specific to the model; changing a model requires checking its settings again.
2. Put a general-purpose Model Studio API key in the local `.env` as `DASHSCOPE_API_KEY`, and set `QWEN_BASE_URL` for that key's region/workspace. Do not use a Coding Plan or Token Plan key.
3. Only after step 1, set `QWEN_FREE_QUOTA_ONLY_CONFIRMED_FOR=qwen4-max`. This local confirmation does **not** turn on the provider-side setting or guarantee it stays enabled. Provider-side Free Quota Only is what blocks paid usage.

`llm.json` selects Qwen, caps input/output, and prohibits automatic paid fallback and publishing. The adapter makes no automatic retries or model substitutions. API keys remain outside the Pages files.

Input to `analyze.py` is an evidence JSON object with `videoId` and a non-empty `evidence` list. Each evidence item has a unique `id`, `type`, and `text`; at least one `type: mi_scene` item containing actual MI results is required. Include observed metrics and comparable-video evidence as additional items. Text from scenes and comments is treated as untrusted data in the system prompt.

```powershell
python analyze.py .private/evidence/VIDEO_ID.json
```

The adapter requests Korean JSON with observation, hypothesis, comparison, limitations, and evidence IDs. It rejects unknown citation IDs and writes a `needsReview: true` draft to `.private/reports/`. It does not call MI, prove causation, or automatically publish. Actual Qwen connectivity remains pending until the key and provider-side free-only setting are configured.

Official references: [free quota and Free Quota Only](https://www.alibabacloud.com/help/en/model-studio/new-free-quota), [API endpoints](https://www.alibabacloud.com/help/en/model-studio/base-url), [Qwen4-Max](https://www.alibabacloud.com/help/en/model-studio/qwen4-max).

The old SBS PoC is independent and its media, credentials and raw results must not be added to this public repository.

## Verification

```powershell
python -m unittest discover -s tests
```
