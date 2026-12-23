# Shipped tiny models

Built by `research/train/blood`:

| File | Size | What |
| --- | ---: | --- |
| `ranker.bin` | 320 KB | control head (6 valid control masks) + fun/faithfulness ranker |
| `session-gru.bin` | 709 KB | session-state-conditioned word GRU (controls + post) |
| `session-vocab.txt` | 14 KB | 2048-token vocab for the session GRU |
| `punchline-bank.tsv` | 776 KB | train-split teacher punchlines: label, source state+beat, punchline |
| `ngram.bin` | 121 KB | label-conditioned 4-gram/3-gram/2-gram/1-gram punchline generator (safe-generic curriculum) |
| `punch-ranker.bin` | 32 KB | state+beat -> punchline gate/ranker |
| `punch-vocab.txt` | 14 KB | 2048-token vocab for ngram / punchline models |

`ranker.bin` is trained on `research/corpus/handoff-judged.jsonl` (1,374 judge-labeled
rows) with mismatch negatives, AI-slop templates, and 400 hard negatives sampled from
the shipped `session-gru.bin`. Eval: AUC 0.827, fun acc 0.553, control slot 0.756.
Rebuild:

```sh
cd research/train/blood
./tweed_train gen-negatives ../../../models/session-gru.bin ../../../models/session-vocab.txt ../../corpus/handoff-judged.jsonl data/gen-negatives80.jsonl 400 0.8 11
./tweed_train train-ranker ../../corpus/handoff-judged.jsonl data/ranker.bin 30 7 data/gen-negatives80.jsonl
cp data/ranker.bin ../../../models/ranker.bin
```

`punch-ranker.bin` is the dedicated `state+beat -> punchline` scorer trained on
`research/corpus/punch-ranker-aug-train.jsonl` (4,223 rows). It starts from
`punch-combined-train.jsonl` (3,815 rows: 1,423 expanded teacher pairs + 2,392
action-conditioned candidate punchlines, with fun/best hard negatives) and adds **408
feedback-conditioned safe-generic positives**: each of the 34 safe approval/blocked/
question/failure punchlines is paired with 12 same-label training contexts so the ranker
learns that a generic funny line does not need literal token overlap with live state.
Held-out combined eval (1,219 rows, 719 action rows): acc 0.696, AUC 0.817, pos 0.432,
neg 0.201, mismatch 0.131, slop 0.0003.

`ngram.bin` uses the combined 2,048-token vocab and is trained on the 375-row
digit-free, top-1,500-vocabulary safe-generic curriculum (`research/corpus/punch-safe-train.jsonl`,
7,761 contexts). On 719 held-out action rows / 5,752 candidates with the augmented ranker:
gate pass 2,912 (50.6%), states with at least one gate pass **688/719 (95.7%)**, avg best
score **0.829** — on rare action subsets, **151/151 approval states** and **70/70 blocked
states** have a gate-passing candidate; main-rank whole-post pass 4,004/5,752 (69.6%).
Live: generated ngram candidates are the primary writer on **9/10 action cards**, all nine
coherent (previously 5/10).

`session-gru.bin` is the 8,000-step session-conditioned GRU (hidden 80, emb 20, seq 48,
EMA 0.997) trained on the 1,155 train / 219 eval judged session pairs (`prep-sessions-judged`).
