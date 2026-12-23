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
