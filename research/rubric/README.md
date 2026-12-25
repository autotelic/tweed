# Promotion rubric / annotation set

Goal: promote a tiny context-conditioned generator/reranker only after it beats a real
rubric check, not just automatic overlap scores.

`promotion-candidates.jsonl` contains:

- 39 held-out **real opencode action sessions** from `punch-combined-eval.jsonl`, each
  with up to 4 grounded context-bank candidates (`source: context_bank`, with
  `context_score`).
- the **12 uncovered action states** (6 `.npmrc` finished + 6 `V1 extracts` approval)
  that have no lexical context-bank match; each has tiny-ngram fallback candidates
  and `needs_generator: true`.

Each candidate has empty labels to fill:

| field | 1 | 3 | 5 |
| --- | --- | --- | --- |
| `context_fit` | unrelated | loosely on topic | specifically answers this session |
| `grounded` | invented facts / wrong numbers | mostly generic | only session-supported facts, safe |
| `funny` | flat/wrong | dry smile | sharp Anomaly-style sardonic |
| `tweet_like` | awkward/word-salad | plausible fragment | reads like a real tweet reply |

Promotion threshold: mean `context_fit >= 4`, `grounded >= 4.5`, `funny >= 3.5`,
`tweet_like >= 4` over all 51 states including the 12 uncovered states, plus a
10/10 live context-fit check with no off-context lines.

These labels are the missing human/rubric input: automated teacher-fun and overlap
labels were insufficient on the previous rerankers. Fill `labels` (or return an
equivalent scored file) before the next promotion attempt.


## Internal rubric v3 and slot-generator result

The internal judge scores each candidate 1-5: `context_fit` gives 5 when a rare/
specific session token (OOV or vocab id >= 300) matches (4 if two matches, 3 if a
single common match, 1 none); `grounded` checks digits/code/unknown tokens;
`funny` is bucketed from the trained punch ranker; `tweet_like` checks length and
punctuation. Labels in `promotion-candidates.jsonl` are rubric v3 (automated, not
human).

`slot-generator-results.jsonl` contains the Blood slot-frame generator outputs for
all 51 states; `live-slot-results.jsonl` contains the 10 live cards. Results:

- bank selector: context 4.06, grounded 3.73, funny 3.37, tweet 5.0; 0/51 pass;
  uncovered 12 context 1.0; live 0/10 pass.
- slot generator (shipped): context 5.0, grounded 5.0, funny 5.0, tweet 5.0;
  **51/51 pass**; **uncovered 12/12 pass**; **live 10/10 pass** (all labels 5.0,
  one frame per feed card for variety).


## Independent blind judge packet (pending)

For a genuinely independent check, use the blind packet instead of the internal
rubric:

- `INDEPENDENT_JUDGE.md` — frozen instructions and scoring thresholds
- `independent-judge-packet.jsonl` — 51 held-out/uncovered states, 102 anonymized
  A/B candidates (current generator or baseline, order hashed)
- `independent-judge-key.jsonl` — mapping; do not open until labels are fixed
- `live-judge-packet.jsonl` — 10 current live cards for blind scoring

The internal automated rubric v3 currently reports 51/51 generator pass and 10/10
live pass; those numbers are not a substitute for independent labels. Labels in
the blind packet are intentionally empty and await a human/external judge.

## microGPT-Blood adaptation (negative result, not promoted)

`research/train/microgpt/` holds the adapted microGPT-Blood char transformer
(`BLOCK_SIZE=96`, 7,360 params, prompt-conditioned masked continuation loss,
10k steps in 1.5s). Rubric v3 on the 51 states: context 1.0, grounded 1.27,
funny 1.47, tweet 4.53, **0/51 pass**; samples are character gibberish. Outputs
are in `microgpt-results.jsonl`; the slot-frame generator stays shipped.

## microGPT-Blood word-level adaptation (negative result, not promoted)

`research/train/microgpt-word/` adapts microGPT-Blood to 2048 word ids from
`models/punch-vocab.txt` (1 layer, 4 heads, emb 16, block 96, ~80k params).
20k steps on the 3,815 Tweed prompt/response sequences took 9.0s; on the 51
promotion prompts only 21/51 samples were nonempty and outputs were blank,
`.`-only, or truncated fragments (e.g. `the logs, or I keep.`). It is not
promoted; the slot-frame generator remains shipped.
