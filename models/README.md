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
| `context-bank.tsv` | 270 KB | 4,025 train-only teacher/action punchlines: label, punchline |
| `slot-frames.tsv` | 8.4 KB | 158 train-only slot-frame templates for the context-conditioned generator |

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

**Context-conditioned selector** (`models/context-bank.tsv`, 4,025 train-only lines
from `punch-combined-train.jsonl` + `punchline-pairs.jsonl`, digit/code/curly-quote
filtered). The bridge scores every bank line against the live session's title, handoff
beat, and state tokens with:
- light morphological matching (`files/file`, `column/columns`, `refactor/refactoring`,
  `deliveries/delivery`) without unrelated prefix matches (`code` vs `codebase`);
- live-token rarity weighting (common tokens id < 240 ignored; OOV fallback to punch
  token rarity; capped rarity), same-label 1.15× bonus, and title/beat/state weights;
- digit support, number-word support, dangling-tail guard, code/underscore rejection,
  and a groundedness rule (specific session-token match required, at most 3 unknown
  non-generic tokens, no code tokens);
- threshold 2.0; best context candidate overrides ngram, with ngram candidates as
  fallback and feed-wide duplicate suppression.

Measured live after this change: **10/10 action cards** use context-matched punchlines,
including refactor → `I kept refactoring after you narrowed the scope...`, external
sharing → `I approved external sharing and closed the tab like a door.`, projects list
columns → `every relationship got a before and after, and no column for during.`,
enterprise readiness → `readiness signed off; the enterprise remains a work in progress.`,
inventory/rollover → `I'm negotiating with the names, and inventory has joined the talks.`
Manual rubric over the 10 live cards: context fit ~4.4/5 (5 cards 5/5), humor ~3.6/5,
grounded ~4.4/5; 0 off-topic install/screenshot/tenant lines remain.

Bridge compatibility fixes retained: tweet/candidate cap 280 chars (X limit), generic
vocab aligned to top-1,500 safe curriculum, and dangling-tail guard narrowed to true
incomplete determiners/prepositions/conjunctions (plus number-word checks).

`session-gru.bin` is the 8,000-step session-conditioned GRU (hidden 80, emb 20, seq 48,
EMA 0.997) trained on the 1,155 train / 219 eval judged session pairs (`prep-sessions-judged`).

Two learned context rerankers were trained/evaluated (`train-context-ranker`,
`train-context-linear`; held-out 707/719 coverage) but neither passed the live 10/10
context-fit promotion gate, so no reranker model is shipped. `models/context-bank.tsv`
is retained as a fallback behind the shipped slot-frame generator.


## Shipped tiny context-conditioned generator

`models/slot-frames.tsv` (158 frames, 8.4 KB; one frame used per feed card) is mined from train-only combined
teacher punchlines: each frame replaces one context-matched keyword with `{X}`,
keeps only generic non-slot vocabulary, and restricts the slot to a noun position
with number/verb agreement. The bridge (`generate_slot_punchline`) extracts up to
8 session keywords from title/beat/state, fills frames with strict safety and
grounding checks, rejects used lines, and selects by specific context match +
fun-ranker score. The slot generator is the **primary writer**; the context bank
and ngram are fallbacks. Internal rubric v3 on 51 held-out/uncovered states:
**context 5.0 / grounded 5.0 / funny 5.0 / tweet 5.0, 51/51 pass** (bank selector
4.06 / 3.73 / 3.37 / 5.0, 0/51 pass); live **10/10** varied cards pass at 5.0 all
dimensions (one frame per card).
