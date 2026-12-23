# Blood tweet-model trainer

A from-scratch neural language model trainer written entirely in Blood.
It reads the Anomaly tweet corpus plus the fun handoff posts and trains either:

- a byte-level GRU (`train-gru` / `sample-gru`), or
- a word/punctuation-token GRU with a 2048-token vocabulary (`train-wgru` / `sample-wgru`),
- a session-state-conditioned word GRU that predicts controls + post (`train-session` / `sample-session`),
- a tiny teacher-distilled 6-control classifier + fun/faithfulness ranker (`train-ranker`,
  `rank`, `sample-ranked`),
- plus the original fixed-window byte MLP (`train` / `sample`) kept for comparison.

Corpus preparation and tokenization are also Blood (`prep.blood`); there is no
Bun/TypeScript prep step anymore.

## Build and test

Requires Blood (`~/.blood/bin/blood`). `wasm-ld` is not needed for this native
binary.

```sh
sh research/train/blood/build.sh
```

`build.sh` runs `blood load`, `blood test`, `blood check`, `blood lint`, builds
`tweed_train`, then runs:

```sh
./tweed_train prep ../../corpus/anomaly-tweets.jsonl ../../corpus/fun-handoff-posts.txt data
```

That writes `data/tweets.txt`, `data/fun-posts.txt`, `data/corpus.txt`,
`data/vocab.txt` (id 0 = `<unk>`, id 10 = `<eol>`), and `data/words.u16`
(little-endian u16 token ids). When `research/data/mlx-fun/{train,valid}.jsonl`
exists, it also writes the session-conditioned stream:

- `data/session-vocab.txt` — word ids start at 32; 1 = `<sep>`, 2..7 = control-on tokens,
  8,9,11..14 = control-off tokens, 10 = `<eol>`
- `data/sessions-train.u16` / `sessions-valid.u16` — per line:
  `header tokens, <sep>, 6 control tokens, <sep>, post tokens, <eol>`

The header is `project + task + ask + compact context`; the label is **not** in the
header, so the model learns to infer controls from the state itself.

## Train and sample

```sh
cd research/train/blood

# word-level GRU (the best model so far)
./tweed_train train-wgru data/words.u16 wgru.bin 20000 2 32 20 80 0.0025 1
./tweed_train sample-wgru wgru.bin data/vocab.txt 10 70 0.7 3 40

# byte-level GRU
./tweed_train train-gru data/tweets.txt gru.bin 30000 2 32 16 64 0.003 1
./tweed_train sample-gru gru.bin "" 10 140 0.7 3

# session-state -> controls + post
./tweed_train prep-sessions-judged ../../corpus/handoff-judged.jsonl data/judged
./tweed_train train-session data/judged/sessions-train.u16 data/judged/sessions-valid.u16 data/judged/session.bin 8000 2 48 20 80 0.0025 1 0.997
./tweed_train sample-session data/judged/session.bin data/judged/session-vocab.txt "jig balance rollover review the fix the rollover timeout fix is green tests added" 5 50 0.7 3 40
./tweed_train eval-session data/judged/session.bin data/judged/session-vocab.txt data/ranker.bin ../../corpus/handoff-judged.jsonl 3 50 0.75 5 0.05
```

`train-session` uses masked loss (header tokens are context only), linear warmup + decay
LR, and EMA shadow weights. `sample-session` predicts each of the six control slots by
comparing the on/off logits, then samples the post until `<eol>`.

## Punchline experiment

`prep-punchlines` builds `state + beat -> punchline` pairs from
`research/corpus/punchline-pairs.jsonl`. Action-only mode (`prep-punchlines-action`, 517 train / 144 valid) with compact
`label project task ask beat` conditioning and special-token masking reached valid loss
~5.59 (overfit) and still produced word-level noise; full compact mode reached ~4.44.
Neither is **promoted** into `models/`. `eval-punch` on 39 held-out action opencode
sessions shows the model passes the current ranker gate often (52.6%), but the beat
dominates the ranker score, so that is not sufficient evidence of punchline quality.
The shipped feed therefore uses grounded beat + ranker-selected sardonic tags and the
teacher-punchline retrieval bank (`models/punchline-bank.tsv`). The optional
`models/punchline-gru.bin` inference path remains for a future checkpoint.

## Tiny n-gram punchline generator

`ngram.blood` trains a label-conditioned word 4-gram/trigram/bigram/unigram
backoff model. The combined teacher/candidate corpus is
`research/corpus/punch-combined-train.jsonl` (3,815 rows: 1,423 expanded teacher pairs
plus 2,392 action-conditioned candidate punchlines from
`research/data/punchline-10k-{train,eval}.jsonl`; train labels: approval 248,
blocked 86, question 46 vs the older 25/5/15). The `punch-vocab.txt` (2,048 tokens)
is built from that combined corpus.

The **shipped generator is trained on an expanded safe-generic curriculum**
(`research/corpus/punch-safe-train.jsonl`, 405 rows). It keeps only digit-free
punchlines of at least 4 content tokens whose content words are inside the top-1,500
vocabulary band (no curly-quote sample lines), lowercases punchlines so capitalized
start tokens are not dropped by the case-sensitive closed vocab, and adds 30 curated
label-agnostic teacher lines to blocked/approval to break top-4 path collisions.
Labels: progress 178, finished 163, approval 31, blocked 27, question 5, failure 1.
(Previously 375 rows with only 19 approval / 9 blocked; the rare expansions removed
the fallback on the final live blocked sessions.)

Held-out combined eval (`punch-combined-eval.jsonl`, 719 action rows):
- `eval-ngram-p` with the final 32 KB feedback-conditioned `punch-ranker.bin`:
  - pass `5144/5752` candidates (89.4%), states with a pass **719/719 (100%)**
  - per label: approval 151/151 states (1204/1208 candidates), blocked 70/70 states
    (557/560), finished 494/494 states (3345/3952), question 4/4 states (32/32)
  - avg score `0.742`, avg best `0.914`
  - ranker training (`data/comb/ranker-final-all.jsonl` train/eval split): acc
    `0.683`, AUC `0.797`, pos `0.445`, neg `0.239`, mismatch `0.182`, slop `0.0003`
  - `punch-ranker-aug-train.jsonl` (4,746 rows) adds 931 hard positives: 64 safe
    approval/blocked/question/failure lines × 12 same-label contexts plus 163
    finished safe lines × 1 context. AUC trades from 0.817 (rare-only) to 0.797 for
    100% held-out state coverage; no-augmentation ranker was 0.826 AUC / 92.1% states.
- `eval-ngram` with the main ranker: whole-post pass `4310/5752 (74.9%)`,
  avg best `0.390`; punch-only pass@0.5 `132/5752`, avg best `0.207`
- model artifact: 130 KB, 8,339 contexts (vs 746 KB / 47,718 contexts for the
  unfiltered combined model, which only won 2/10 live cards)

**Context-conditioned selection**: a compact `models/context-bank.tsv` (4,025
train-only teacher/action lines from combined train + punchline train, filtered of
digits/code/curly quotes) is scored against session title/beat/state tokens using
morphological matching, live-token rarity weighting, same-label bonus and a groundedness
filter (specific session-token match; unknown <=3; no code tokens; number words must
appear in session). Best context candidate (threshold 2.0) overrides ngram; ngram
remains fallback. Manual rubric on the 10 live cards after selection: context fit ~4.4/5
(5 cards 5/5), humor ~3.6/5, grounded ~4.4/5; all 10 live cards context-matched, including
the previously weak refactor, rollover/inventory, external sharing, columns and
enterprise-readiness sessions.

The bridge loads `models/ngram.bin` + `models/punch-vocab.txt`. Per action session
it samples 64 candidates, filters unsafe/duplicate/truncated punchlines, checks
digit support and a groundedness heuristic (at most one unsupported non-generic
content token, no long unsupported rare nouns; generic band aligned to top-1,500),
then scores with `punch_rank_score`. Candidates clearing `ngramGate` (default `0.5`)
are admitted, and the best passing generated candidate becomes the primary writer.
Candidate/tweet cap is X's 280 characters so long-beat blocked sessions fit a
punchline; the dangling-tail guard now only rejects true incomplete determiners,
prepositions, and conjunctions (so complete lines ending in pronouns/verbs pass).
Measured live (gate 0.5, 64 samples): **10 of 10 action cards are generated by the
ngram model**, all coherent, including all blocked and approval sessions:
- `approve the derived view or name your own, but name one.`
- `install it, or confirm it should be there?`
- `we kept the wrapper; the wrapper kept us.`
- `the old rules are still installed somewhere, probably in my head.`
- `the things i don't use have their own users.`
- `we can rebuild it; we have the wrong parts.`
- `addressed to everyone, which is how i read it as addressed to me.`
- `all five pass and not one of them read the page.`
- `no row, no evidence, and somehow a whole claim.`
- `i have never once needed action to take some.`
Progress-only sessions are dropped.

Explored and not promoted:
- **Full-label safe-positive augmentation** (pairing all safe lines across all
  contexts): raised gate coverage but lowered ranker AUC to 0.762 and raised mismatch
  score to 0.239; targeted rare-label + finished (one context each) augmentation kept
  AUC 0.797 while reaching 719/719 states.
- **Finished-lines × 2 or more contexts**: also gave 719/719 states but AUC fell to
  0.794/0.782 with higher mismatch; one finished context was the best tradeoff.
- **Constrained grounded decoding** (filter top-4 choices to top-1,250 vocab +
  session tokens at each step): produced more gate-passing samples but deformed
  tails (`...a door nobody can through.`) and repeated memorized stems, so uniform
  top-4 over the safe-generic curriculum stayed shipped.
- **Unfiltered combined ngram** (746 KB, 47,718 contexts): higher avg-best gate
  score (0.830) but live primary only 2/10 with ungrounded approval/blocked lines.
- **Topic-conditioned ngram** (72-word state/beat lexicon written as extra
  trigram/quad keys): 83,055 contexts / 1.3 MB, but held-out
  `eval-ngram-p` states-with-pass dropped from 663/719 to 611/719 (avg best
  0.830 -> 0.772), so the plain label-conditioned model stayed shipped.
- **Weighted top-4 sampling** using packed count buckets: coherent but repetitive
  (`review and merge.`), reducing held-out gate coverage vs uniform top-4.
- **Pooled rare-label distribution** (all non-finished labels): improved candidate
  count for blocked/question but produced generic progress-style fragments on
  live approval/blocked sessions, so reverted.
- pretraining word GRU on 4,664 teacher posts (`prep-pretrain` + `train-wgru`)
- rejection-sampling self-training (`reject-punch`) improved punchline-only
  candidate pass@0.5 from 4/156 to 15/156 across rounds, but `word salad`
  remained, so the GRU is still gated off live
- expanded fun2 action-conditioned post pairs (`prep-post-pairs`, 1,423 train /
  219 eval) also did not produce a promotable GRU

## Tiny slot-frame context generator (shipped)

`models/slot-frames.tsv` contains 155 train-only frames mined from combined
teacher punchlines by replacing one context-matched keyword with `{X}`, keeping
only generic non-slot vocabulary and restrictive noun-slot/verb-agreement
positions. The bridge generates candidates by filling frames with up to 8
session-derived keywords, filters with `punch_is_safe`/groundedness, and selects
by specific context match + fun-ranker score. It is the primary writer; bank and
ngram are fallbacks. Internal rubric v3 (automated, not human): 51 held-out states
context 5.0 / grounded 5.0 / funny 5.0 / tweet 5.0, **51/51 pass**, **12/12 previously
uncovered states pass**; bank selector 4.06 / 3.73 / 3.37 / 5.0, 0/51 pass; live
10/10 varied cards pass at 5.0 all dimensions (unique frame per card) (see `research/rubric/`).

## Context-conditioned reranker experiments (not promoted)

Two tiny learned rerankers were trained and rubric-evaluated in Blood, both trained
only on train-split data:

1. **Hashed rubric reranker** (`train-context-ranker`): morphological title/beat/state
   keyword features + lexical style, rubric-labeled target = context-match quality ×
   teacher fun label, three same-label mismatch negatives per positive row.
   - Pair metrics: acc `0.596`, AUC `0.804`, pos `0.535`, neg `0.368`, mismatch `0.040`.
   - Held-out rubric (`eval-context-ranker`, 719 action rows, including the 12 states
     with no lexical bank match): selected `707/719 (98.3%)`, grounded `707`, avg
     matched tokens `1.51`, funny avg `0.572`, `funny@0.5` `398/707`, uncovered `12`
     (`.npmrc` finished / `V1 extracts` approval).
2. **16-feature linear rubric reranker** (`train-context-linear`): real-valued rubric
   features (context match q, beat/title/state sums/counts, specific/unknown, same label,
   lexical form, fun-ranker score); trained with gradient descent on rubric targets.
   - Pair metrics: acc `0.799`, AUC `0.923`, pos `0.551`, neg `0.229`, mismatch `0.041`.
   - Held-out rubric: selected `707/719 (98.3%)`, avg matched tokens `1.13`, funny avg
     `0.377`, uncovered `12`.
   - Live exploration still picked off-context lines and was reverted.

Commands:

```sh
./tweed_train train-context-ranker data/comb/context-all.jsonl data/comb/punch-vocab.txt data/comb/context-ranker.bin 30 7
./tweed_train train-context-linear data/comb/context-all.jsonl data/comb/punch-vocab.txt \
  ../../../models/punch-ranker.bin data/comb/context-linear.bin 20 7
./tweed_train eval-context-ranker data/comb/context-linear.bin data/comb/punch-vocab.txt \
  ../../../models/context-bank.tsv ../../../models/punch-ranker.bin \
  ../../corpus/punch-combined-eval.jsonl 0.25
```

**Why neither was promoted:** the promotion gate required beating the bank selector on
held-out funny/grounded rubric *and* 10/10 live context-fit cards. The hashed reranker
matched bank coverage and improved avg matched tokens, but live still produced
off-context lines (`the rest of the pull request files...` for the refactor question,
`Review and confirm it covers what you need...` for enterprise readiness, `I spent the
day putting the word OR between list items...` for Slack triage). The linear reranker
had stronger pair AUC but weaker held-out matched-token/funny rubric and worse live
fit. Both were left out of `models/`; the shipped context-bank selector remains live
at 10/10 context-fit cards. The next promotion attempt needs **human/rubric-labeled
candidate pairs on real opencode sessions** (not teacher-label proxies), including
the 12 uncovered states, because automated teacher labels do not teach live context-fit.

## Tiny distilled ranker + control head

`train-ranker` learns from `research/corpus/handoff-judged.jsonl` (1,374 judge-labeled
state -> post rows, eval split by row):

- **control head**: 6 binary logistic outputs over hashed state tokens/bigrams; at
  inference it picks the best of the six valid control masks (never an invalid mask)
- **rank head**: logistic score over state+post feature hashes: post tokens/bigrams,
  overlap tokens between state and post, length, digit/punctuation/voice buckets
- negatives: judged `fun=1` posts, mismatched posts paired with the wrong state, a bank
  of generic AI-slop templates, and **hard negatives generated by the session GRU**
  (`gen-negatives`, 300 sampled word-salad posts)
- saved model is ~320 KB: `data/ranker.bin` (shipped at `models/ranker.bin`)

```sh
./tweed_train train-ranker ../../corpus/handoff-judged.jsonl data/ranker.bin 30 7
./tweed_train rank data/ranker.bin "<state>" "<candidate post>"
./tweed_train sample-ranked session4k.bin data/session-vocab.txt data/ranker.bin "<state>" 8 50 0.75 3 40 0.0001
```

`sample-ranked` generates N candidates, scores each, keeps the best, and gates the
winner unless its score passes the threshold.

Argument orders:

```
prep <tweets.jsonl> <fun-posts.txt> <out-dir>
train-wgru <words.u16> <out> [steps] [batch] [seq] [emb] [hidden] [lr] [seed]
sample-wgru <model> <vocab> [n] [max] [temp] [seed] [top_k]
train-gru <data> <out> [steps] [batch] [seq] [emb] [hidden] [lr] [seed]
sample-gru <model> [prompt] [n] [max] [temp] [seed] [top_k]
train <data> <out> [steps] [batch] [window] [emb] [hidden] [lr] [seed]
sample <model> [prompt] [n] [max] [temp] [seed]
```

`top_k` masks all but the k highest logits (and token 0 is always masked).
Sampling stops on `<eol>` / newline.

## Model

Word GRU (`train-wgru` defaults): token embedding (16 dims) -> single GRU layer
(hidden 64) -> softmax over 2048 tokens, ~181K params (~709 KB f32). The hidden
state starts at zero at the beginning of each document and carries across
32-token chunks within a line; backprop is truncated per chunk. Adam with
gradient-norm clipping.

## Measured

| model | params | steps | time | eval loss |
| --- | ---: | ---: | ---: | --- |
| byte MLP window 24, hidden 96 | 55,648 | 160,000 | 97 s | 5.52 -> 2.21 |
| byte GRU hidden 64, emb 16 | 36,288 | 30,000 | 195 s | 5.55 -> 1.85 |
| word GRU hidden 64, emb 16, vocab 2048 | 181,440 | 8,000 | 73 s | 7.63 -> 3.73 |
| word GRU hidden 80, emb 20, vocab 2048 | 231,088 | 20,000 | 229 s | 7.62 -> 3.86 |
| session-conditioned GRU hidden 64, emb 16 | 181,440 | 1,000 | 35 s | 7.63 -> 3.70 |
| session-conditioned GRU hidden 64, emb 16 (mlx-fun) | 181,440 | 4,000 | 138 s | valid 3.59 |
| session-conditioned GRU hidden 80, emb 20, seq 48 (judged) | 231,088 | 8,000 | 358 s | valid 4.02 (different eval set) |
| ranker + control head (hashed linear, old GRU negatives) | ~229k f32 (~320 KB) | 30 epochs | 1.5 s | AUC 0.785, fun acc 0.548 |
| ranker + control head (hard negatives from session80) | ~229k f32 (~320 KB) | 30 epochs | 1.5 s | AUC 0.827, fun acc 0.553, control mask 0.493, slot 0.756 |

The 8k judged-data session GRU has higher ranker-scored best candidates in the eval harness
(avg best 0.0020, 14/657 candidates pass 0.001) and is the model shipped in `models/`.
The ranker gate still rejects most GRU samples on live sessions; deterministic grounded
voicepack posts remain the safe fallback until the generator improves.

The word model is a real step up: it produces grammatical handoff-post shapes
(`nothing needed`, `review and merge`, `tests updated`) rather than character
salad. It is still not reliably funny or sardonic in the Anomaly co voice —
samples range from genuinely dry to generic/ungrammatical. The next quality
work is a better training objective/data mix and a humor-aware selection gate,
not just lower cross-entropy.

## Files

- `main.blood` — MLP, GRU CLI commands, shared softmax/sampling/token decoding.
- `gru.blood` — GRU forward, BPTT backward, Adam, line-based training, generation.
- `gen-negatives` — samples the session GRU to build hard-negative training rows.
- `ranker.blood` — Blood control classifier + fun/faithfulness ranker, save/load, scoring.
- `ranker_tests.blood` — ranker/control tests.
- `prep.blood` — Blood corpus prep, tokenizer, and session-pair dataset builder.
- `main_tests.blood`, `gru_tests.blood` — MLP/GRU/tokenizer tests, including a
  finite-difference gradient check for the GRU.
- `build.sh` — test/check/lint/build/prep gate.
