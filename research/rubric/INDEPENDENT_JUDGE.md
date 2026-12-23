# Independent blind judge instructions (FROZEN, do not inspect internal labels)

This packet is for a **human or external independent judge**. Do not look at
`promotion-candidates.jsonl`, `slot-generator-results.jsonl`,
`live-slot-results.jsonl`, or `independent-judge-key.jsonl` before scoring.

Files to score:

- `independent-judge-packet.jsonl` — 51 held-out/uncovered opencode action states,
  each with two anonymized candidates `A` and `B` (order shuffled). Includes the
  12 previously uncovered states.
- `live-judge-packet.jsonl` — the 10 current live cards.

For every candidate fill `labels` with integers 1–5 and optional notes:

| field | 1 | 3 | 5 |
| --- | --- | --- | --- |
| `context_fit` | unrelated to this session | loosely on topic | specifically fits this session/action |
| `grounded` | invented facts / wrong numbers | generic but safe | only session-supported facts and safe details |
| `funny` | flat or nonsensical | dry smile | sharp Anomaly-style sardonic |
| `tweet_like` | awkward/word-salad | plausible fragment | natural tweet reply |

Promotion rule (fixed before scoring): the candidate source must achieve on the
51 held-out states **mean context_fit ≥ 4**, **grounded ≥ 4.5**, **funny ≥ 3.5**,
**tweet_like ≥ 4**, with every state above those thresholds or documented as
fallback, and all 10 live cards must pass context-fit/funny/grounded.

Return the filled JSONL(s) or an equivalent aggregated score table. The key
mapping in `independent-judge-key.jsonl` should only be opened after labels are
fixed.
