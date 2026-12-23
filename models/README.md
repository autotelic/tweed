# Shipped tiny models

Built by `research/train/blood`:

| File | Size | What |
| --- | ---: | --- |
| `ranker.bin` | 320 KB | control head (6 valid control masks) + fun/faithfulness ranker |
| `session-gru.bin` | 709 KB | session-state-conditioned word GRU (controls + post) |
| `session-vocab.txt` | 14 KB | 2048-token vocab for the session GRU |

`ranker.bin` is trained on `research/corpus/handoff-judged.jsonl` (1,374 judge-labeled
rows) with mismatch negatives, AI-slop templates, and hard negatives sampled from
`session-gru.bin`. Rebuild:

```sh
cd research/train/blood
./tweed_train gen-negatives ../../../models/session-gru.bin ../../../models/session-vocab.txt ../../corpus/handoff-judged.jsonl data/gen-negatives.jsonl 300 0.8 3
./tweed_train train-ranker ../../corpus/handoff-judged.jsonl data/ranker.bin 30 7 data/gen-negatives.jsonl
cp data/ranker.bin ../../../models/ranker.bin
```

`session-gru.bin` is the 4,000-step session-conditioned GRU trained on the 889/98
`mlx-fun` train/valid pairs.
