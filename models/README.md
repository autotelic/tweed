# Shipped tiny models

Built by `research/train/blood`:

| File | Size | What |
| --- | ---: | --- |
| `ranker.bin` | 320 KB | control head (6 valid control masks) + fun/faithfulness ranker |
| `session-gru.bin` | 709 KB | session-state-conditioned word GRU (controls + post) |
| `session-vocab.txt` | 14 KB | 2048-token vocab for the session GRU |
| `punchline-bank.tsv` | 776 KB | train-split teacher punchlines: label, source state+beat, punchline |
| `ngram.bin` | 342 KB | label-conditioned 4-gram/3-gram/2-gram/1-gram punchline generator |
| `punch-ranker.bin` | 32 KB | state+beat -> punchline gate/ranker |
| `punch-vocab.txt` | 15 KB | 2048-token vocab for ngram / punchline models |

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

`session-gru.bin` is the 8,000-step session-conditioned GRU (hidden 80, emb 20, seq 48,
EMA 0.997) trained on the 1,155 train / 219 eval judged session pairs (`prep-sessions-judged`).
