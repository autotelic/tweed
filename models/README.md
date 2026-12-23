# Shipped tiny models

Built by `research/train/blood`:

| File | Size | What |
| --- | ---: | --- |
| `ranker.bin` | 320 KB | control head (6 valid control masks) + fun/faithfulness ranker |
| `session-gru.bin` | 709 KB | session-state-conditioned word GRU (controls + post) |
| `session-vocab.txt` | 14 KB | 2048-token vocab for the session GRU |
| `punchline-bank.tsv` | 776 KB | train-split teacher punchlines: label, source state+beat, punchline |
| `ngram.bin` | 130 KB | label-conditioned 4-gram/3-gram/2-gram/1-gram punchline generator (expanded safe-generic curriculum) |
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
`research/corpus/punch-ranker-aug-train.jsonl` (4,746 rows). It starts from
`punch-combined-train.jsonl` (3,815 rows: 1,423 expanded teacher pairs + 2,392
action-conditioned candidate punchlines, with fun/best hard negatives) and adds **931
feedback-conditioned safe-generic positives**:
- 64 safe approval/blocked/question/failure punchlines × 12 same-label contexts, so a
  generic funny line does not need literal token overlap with live state;
- 163 finished safe punchlines × 1 same-label context, closing the residual finished
  action states.
Held-out combined eval (1,219 rows, 719 action rows): acc 0.683, AUC 0.797, pos 0.445,
neg 0.239, mismatch 0.182, slop 0.0003. AUC trades down from 0.817 (rare-only
augmentation) to 0.797 for full held-out coverage; the original ranker without any
safe-positive augmentation was 0.826 AUC but only 92.1% state gate coverage.

`ngram.bin` uses the combined 2,048-token vocab and is trained on the 405-row
digit-free, top-1,500-vocabulary safe-generic curriculum (`research/corpus/punch-safe-train.jsonl`,
8,339 contexts, lowercased so capitalized start tokens are not dropped). The corpus
expanded rare action examples by adding 30 curated label-agnostic teacher lines to
blocked/approval, giving approval 31 and blocked 27 safe-generic rows (plus 178
progress, 163 finished, 5 question, 1 failure). On 719 held-out action rows / 5,752
candidates with the final ranker: gate pass **5,144 (89.4%)**, states with at least one
gate pass **719/719 (100%)** (approval 151/151, blocked 70/70, finished 494/494,
question 4/4), avg score 0.742, avg best **0.914**; main-rank whole-post pass
4,310/5,752 (74.9%). Live: generated ngram candidates are the primary writer on
**10/10 action cards**.

Bridge compatibility fixes for the final push: tweet/candidate cap raised from 240 to
X's 280-character limit (long-beat blocked sessions fit a punchline), generic vocab
allowance aligned to the top-1,500 safe curriculum, and the dangling-tail guard narrowed
to true incomplete determiners/prepositions/conjunctions so complete lines like
`...addressed to me.` are not rejected.

`session-gru.bin` is the 8,000-step session-conditioned GRU (hidden 80, emb 20, seq 48,
EMA 0.997) trained on the 1,155 train / 219 eval judged session pairs (`prep-sessions-judged`).
