# Whoa!

YouTube trends, explained with evidence.

- Web board: https://nasser-lim.github.io/whoa/
- GCP display name: **Whoa**
- GCP project ID: `trendlens-yt-20261209` (immutable ID created under the initial working name)
- Frontend: plain HTML/CSS/JavaScript, GitHub Pages `main:/docs`
- Collector: Python 3.11+, standard library only

## Default CLI: comparative research

```powershell
python research.py VIDEO_ID
python research.py --pending-comparisons --jobs 3
# Inspect selection without requesting NAVER MI or Qwen:
python research.py VIDEO_ID --plan
# Override the two controls in high/low order:
python research.py VIDEO_ID --controls HIGH_VIDEO_ID LOW_VIDEO_ID
# Single-video analysis is an explicit exception:
python research.py VIDEO_ID --single
# A video ID beginning with '-' uses the standard argument separator:
python research.py --publish-reviewed -- -phHkuvt2N4
```

The default pipeline discovers same-channel controls via YouTube search, filters duration/publication age, excludes instrumental uploads, and keeps recognizable trailer format when the target is a trailer. It chooses the high/low cumulative-view pair within the 12 closest-age eligible uploads. The full eligible pool and selection timestamp are cached privately. It processes NAVER MI for all three videos, collects bounded comments and metrics, then requests a Qwen comparison draft. High/low are relative to the selected control pool; publication-age and song differences remain visible. An insufficient comparison pool raises an error rather than silently changing to single-video research. Format, song identity and marketing still require review.

Cached NAVER MI results are reused. Read timeouts can resume only with a known asset ID. Qwen errors remain in `draft_error.json` for review; there is no automatic paid fallback or repeated inference on resume. CLI state stays `needs_review`, never complete, until the three-video evidence and four scene dimensions are reviewed. The existing `media.py`, `evidence.py`, and `analyze.py` commands are low-level single-target tools; use `research.py` as the project entry point.

After reviewing the draft and actual source intervals, save `.private/research/VIDEO_ID/reviewed.json` with `mode: comparison`, `reviewedAt` and `needsReview: false`. `python research.py VIDEO_ID --publish-reviewed` validates the report citations, three distinct video IDs, NAVER MI evidence for every video and four source-linked scene dimensions before writing the local board and scene comparison data. GitHub publication remains a separate deployment step. A metadata-only reference list cannot pass this gate.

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
3. Obtain an authorized media source for NAVER MI.
4. Analyze scenes, speech and narrative structure with NAVER MI.
5. Generate a private Qwen draft and review observations, hypotheses, comparison evidence and limitations.
6. Export only approved public analysis fields to the board.

The board publishes real YouTube metadata and reviewed NAVER MI/Qwen reports. No popular-video cause is inferred from a title or view count. The UI renders `miStatus: complete` plus `analysis.observation`, `hypothesis`, `comparison`, `limitations` and linked evidence when reviewed results are supplied. A metric refresh preserves reviewed reports. Comparative research is the default, but these exploratory comparisons are not matched-age causal controls. No scheduler is configured.

## End-to-end pilot

Install `requirements.txt`, ffmpeg and a supported Node runtime for yt-dlp. Add the NCP credentials, workspace/bucket and `FFMPEG_PATH`/`NODE_PATH` to local `.env`. `media.py` creates a separate **Whoa** NAVER MI project and stores objects under `whoa/`; old PoC assets and projects are not changed. Only use media sources you are authorized to analyze.

```powershell
python collect.py --region KR --count 24
python research.py VIDEO_ID
# Review all three videos and four scene dimensions, then export:
python research.py VIDEO_ID --publish-reviewed
```

`media.py` privately caches downloads, proxies, import/index/summary results and resume state. Requests already completed are reused. Media is not published to Pages. NAVER MI is a separate metered NCP service; the Qwen free allocation does not cover NAVER MI charges.

The default `research.py` collects up to 30 relevance-sorted and 30 time-sorted top-level comments separately for all three videos, deduplicates them, and selects up to six per ordering without author information for the private draft. This is a biased sample, not an estimate of all viewers' reactions. Zero comments and failed comment requests remain distinct. Long lyrics are not exported as viewer opinions. The legacy low-level `evidence.py` has only metadata references; it cannot create a completed comparative study. Popularity hypotheses remain unproven until controlled content experiments or a stronger comparison design are available.

## Qwen analysis drafts

Selected provider: **Alibaba Cloud Model Studio**, model **qwen4-max**, using the account's free quota. This is a metered model with a limited free allocation, not an unlimited free service.

Before any live request:

1. Enable **Stop-on-Exhaust / Free Quota Only** for this exact model in the Model Studio console. Confirm remaining quota and expiration there. Quota is specific to the model; changing a model requires checking its settings again.
2. Put a general-purpose Model Studio API key in the local `.env` as `DASHSCOPE_API_KEY`, and set `QWEN_BASE_URL` for that key's region/workspace. Do not use a Coding Plan or Token Plan key.
3. Only after step 1, set `QWEN_FREE_QUOTA_ONLY_CONFIRMED_FOR=qwen4-max`. This local confirmation does **not** turn on the provider-side setting or guarantee it stays enabled. Provider-side Free Quota Only is what blocks paid usage.

`llm.json` selects Qwen, caps input/output, and prohibits automatic paid fallback and publishing. The adapter makes no automatic retries or model substitutions. API keys remain outside the Pages files.

Input to `analyze.py` is an evidence JSON object with `videoId` and a non-empty `evidence` list. Each evidence item has a unique `id`, `type`, and `text`; at least one `type: mi_scene` item containing actual NAVER MI results is required. Include observed metrics and comparable-video evidence as additional items. Text from scenes and comments is treated as untrusted data in the system prompt.

```powershell
python analyze.py .private/evidence/VIDEO_ID.json
```

The adapter requests Korean JSON with observation, hypothesis, comparison, limitations, and evidence IDs. It rejects unknown citation IDs and writes a `needsReview: true` draft to `.private/reports/`. It does not itself call NAVER MI, prove causation, or automatically publish. Qwen model-list authentication was verified; live inference reports record token usage privately. Provider-side Stop-on-Exhaust for qwen4-max was independently verified as Enabled in the Singapore Model Studio console on 2026-12-09, in addition to the user confirmation. The local flag does not poll or enforce that provider setting.

Official references: [free quota and Free Quota Only](https://www.alibabacloud.com/help/en/model-studio/new-free-quota), [API endpoints](https://www.alibabacloud.com/help/en/model-studio/base-url), [Qwen4-Max](https://www.alibabacloud.com/help/en/model-studio/qwen4-max).

The old SBS PoC is independent and its media, credentials and raw results must not be added to this public repository.

## Scene comparisons (2026-12-09)

The public viewer presents source-linked text comparisons for twelve studies with four functional lenses (opening, development, emphasis, ending) and three videos per lens. There are 144 comparison cells linked to 198 source intervals from cached NAVER MI summaries. The complete studies reference 36 distinct source videos. Scene captures and the enlarged-image viewer have been removed from the published site, including the method example. Original YouTube thumbnails remain. No cached media or full NAVER MI responses are published.

The main board labels controls as 비교군 대박 사례 / 비교군 폭망 사례; the modal uses 대박 사례 / 폭망 사례. Section titles in the modal use a two-line quotation with vertical padding. The title information icon links to `method.html#comparison`; both footers show 임태우 and the requested contact address.

## Verification

```powershell
python -m unittest discover -s tests
```


## Research v2 (2026-12-09)

The report now focuses on popularity mechanisms; SBS adaptation suggestions have been removed. The public [method page](https://nasser-lim.github.io/whoa/method.html) documents five research lenses, their transfer limits, the comparison design and evidence levels. Source definitions live in `docs/data/research.json` and are also supplied to Qwen.

Reports distinguish existing demand/exposure, viewing, discussion and sharing. Each of 3–4 mechanisms must include a claim, supporting evidence, a competing explanation and a falsifiable test. Validators reject unknown inline evidence and theory IDs. A paper is a lens, not proof that a mechanism caused this video's performance. No synthetic virality score is produced.

The two initial cases reuse the 2026-12-09 10:28 KST snapshot. All 60 sampled comments per video were read, versus eight excerpts in v1. A single AI reviewer used explicit multi-label coding rules; counts are descriptive of these non-probability samples only. Independent double coding and inter-rater reliability have not been done. Unverified personal claims were excluded from quotation and causal interpretation. Timing mentions are string matches, not replay counts. Private codebooks preserve sample indices; public evidence provides rules, counts by sampling order and traceable sample IDs.

`research_evidence.py VIDEO_ID` rebuilds cached evidence without an API call. `evidence.py` also includes all bounded comment samples and derived descriptive ratios on new collections. Coding is optional and must correspond to the exact cached sample; it is never transferred to new comments. Qwen drafts and raw responses remain private until `review.py --approve` validates and publishes the allowed fields. The output cap is 6,500 tokens with thinking disabled; no paid fallback or automatic retry.

Next research design: prospectively sample ordinary and low-performing videos alongside popular ones, match format/franchise/language/age, observe 1h/6h/24h/48h/72h/7d, obtain owner Analytics if available, and test alternative explanations. These are a design, not a completed matched study or a running schedule. Public cumulative counts cannot reconstruct missing historic observations or identify a sharing cascade.


## Comparative case review (2026-12-09)
Five additional official trailer uploads were processed in NAVER MI. The latest 50 uploads from each original channel were screened for titles containing 예고편 and durations of 60–240 seconds (Sony 14, Warner 5). Sony's Nightingale pair matches film, title, length and near publication time. Warner's Panic Carefully/Remain contrast is a looser same-channel format comparison, with a second Remain upload as a within-film sensitivity check. Very recent Godzilla reupload was excluded from low-performance classification. These are outcome-selected exploratory comparisons, not randomized or matched-age causal controls. Public comparisonStudy includes the screened pool, selection rationale, timestamp, metadata, interpretable findings, limitations and linked NAVER MI scenes. Original reports retain their original snapshot; comparison metrics carry a separate timestamp. Raw media, full NAVER MI responses and Qwen drafts remain private. Human-readable editorial review removes unsupported causal rankings and avoids claiming identical editing from NAVER MI summary similarity.


## Five completed studies (2026-12-09)

Added three real studies from the existing candidate list: a 60-second Avengers promotion, a live wedding entrance performance, and the Ghost Train animated music video. Nine additional source videos (three targets, six controls) were processed in NAVER MI: 96 scene summaries. Relevant/time comment samples contain 531 deduplicated comment IDs across these nine videos. For the three targets, 178 IDs were collected; 165 had nonempty text, and two confirmed uploader comments were excluded, leaving 163 viewer excerpts for the private evidence/review. These are non-probability samples, not distinct-viewer counts or an estimated reaction distribution.

Each new comparison study preserves the screened pool, current metadata, scene references, selection caveats and a concise presentation object. The wedding controls differ in event format and age; the Avengers lower-view comparator is a sports collaboration, not an interchangeable trailer; music controls differ in song, character configuration and publication age. Those differences remain visible rather than being treated as causal controls. Qwen drafts were reviewed to remove unsupported causal ranking, first-appearance claims and audience-mix inference from like ratios. Original report snapshots remain explicit when candidate metrics refresh.

The middle target tile now has a blue border and pale fill around the full tile in both board cards and modals. Research counts are derived from the completed board entries. No schedule was enabled.

## Seven additional comparative audio cases (2026-12-09)

Upgraded Pastel, Deep White, Love is Blind, FOREVER FOR RIVER (BLUE HOUR), I'm Not Needed, One Love Heals Another, and I See You to actual three-video research. Fourteen new controls were processed in NAVER MI; the 21 audio sources contain 254 scene summaries and 290 deduplicated sampled comment IDs. The board now has twelve comparative studies and a twelve-case overview. Qwen drafts were editorially rewritten to remove unsupported causal rankings, arbitrary retention thresholds, invalid citations, and full lyrics. Same-time CODE KUNST uploads share a similar visual format, while the PATEKO comments raise prior-listening history as a competing explanation. These are useful contrasts, not causal estimates. Sparse comments, comment-fetch failures and uninformative NAVER MI intervals remain explicit; no new scene captures were added.

`research.py` validates reviewed publication against all three videos' cited evidence and the exact cached NAVER MI scene/start/end intervals. It rejects unchecked extractive placeholders, reuses completed work on rerun, and can register a reviewed new target in the board. Completion state changes only after local board and scene export. Empty pending batches exit successfully. The standard `--` separator supports video IDs beginning with a hyphen. Research buttons retain reduced-motion support.
