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
`research/corpus/punch-combined-train.jsonl` (3,815 rows: 1,423 expanded teacher pairs +
2,392 action-conditioned candidate punchlines, with fun/best hard negatives). Held-out
combined eval (1,219 rows, 719 action rows): acc 0.704, AUC 0.826, pos 0.465, neg 0.215,
mismatch 0.130, slop 0.0003.

`ngram.bin` uses the combined 2,048-token vocab and is trained on the 375-row
digit-free, top-1,500-vocabulary safe-generic curriculum (`research/corpus/punch-safe-train.jsonl`,
7,761 contexts). On 719 held-out action rows / 5,752 candidates: gate pass 1,746 (30.4%),
states with at least one gate pass 662/719 (92.1%), avg best score 0.784; main-rank
whole-post pass 4,004/5,752 (69.6%). Live: generated ngram candidates are the primary writer
on 5/10 action cards, all five coherent (previously 2/10).

`session-gru.bin` is the 8,000-step session-conditioned GRU (hidden 80, emb 20, seq 48,
EMA 0.997) trained on the 1,155 train / 219 eval judged session pairs (`prep-sessions-judged`).
