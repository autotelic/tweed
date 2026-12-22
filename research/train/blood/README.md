# Blood tweet-model trainer

A from-scratch neural language model trainer written entirely in Blood.
It reads the Anomaly tweet corpus plus the fun handoff posts and trains either:

- a byte-level GRU (`train-gru` / `sample-gru`), or
- a word/punctuation-token GRU with a 2048-token vocabulary (`train-wgru` / `sample-wgru`),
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
(little-endian u16 token ids).

## Train and sample

```sh
cd research/train/blood

# word-level GRU (the best model so far)
./tweed_train train-wgru data/words.u16 wgru.bin 20000 2 32 20 80 0.0025 1
./tweed_train sample-wgru wgru.bin data/vocab.txt 10 70 0.7 3 40

# byte-level GRU
./tweed_train train-gru data/tweets.txt gru.bin 30000 2 32 16 64 0.003 1
./tweed_train sample-gru gru.bin "" 10 140 0.7 3
```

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

The word model is a real step up: it produces grammatical handoff-post shapes
(`nothing needed`, `review and merge`, `tests updated`) rather than character
salad. It is still not reliably funny or sardonic in the Anomaly co voice —
samples range from genuinely dry to generic/ungrammatical. The next quality
work is a better training objective/data mix and a humor-aware selection gate,
not just lower cross-entropy.

## Files

- `main.blood` — MLP, GRU CLI commands, shared softmax/sampling/token decoding.
- `gru.blood` — GRU forward, BPTT backward, Adam, line-based training, generation.
- `prep.blood` — Blood corpus prep and tokenizer.
- `main_tests.blood`, `gru_tests.blood` — MLP/GRU/tokenizer tests, including a
  finite-difference gradient check for the GRU.
- `build.sh` — test/check/lint/build/prep gate.
