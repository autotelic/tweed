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
backoff model from train-split teacher punchlines. The model is ~342 KB and
generates punchlines directly (with sentence-boundary trimming), rather than
retrieving them. `eval-ngram` on 39 held-out action opencode sessions gives:

- whole-post ranker pass `197/312 (63.1%)`, avg best `0.564`
- punch-only score `avg best 0.232`, `8/312` candidates above `0.5`

The bridge loads `models/ngram.bin` + `models/punch-vocab.txt` and a dedicated
`models/punch-ranker.bin` (state+beat -> punchline scorer, trained on
`punchline-pairs.jsonl`). It samples 16 punchlines per action session, filters
unsafe/used punchlines, and admits generated candidates that clear the punch-only
`ngramGate` (default `0.5`) into the ranked candidate set. The tiny generator
wins live cards whenever its candidate beats curated tags/retrieval on the final
ranker (currently 3 of 10 live action cards). Blocked/failure labels fall back to
curated tags when the label bank is too small; progress-only sessions are
dropped.

Additional hills explored (kept as commands, not promoted):
- pretraining word GRU on 4,664 teacher posts (`prep-pretrain` + `train-wgru`)
- rejection-sampling self-training (`reject-punch`) improved punchline-only
  candidate pass@0.5 from 4/156 to 15/156 across rounds, but `word salad`
  remained, so the GRU is still gated off live
- expanded fun2 action-conditioned post pairs (`prep-post-pairs`, 1,423 train /
  219 eval) also did not produce a promotable GRU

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
