# Blood tweet-model trainer

A from-scratch, dependency-free neural language model trainer written in Blood.
It reads the Anomaly tweet corpus and trains a tiny byte-level model:

```
last 24 bytes -> embedding lookup (12 dims each) -> tanh hidden (96) -> softmax(256 bytes)
```

With the sample config below the whole model is **55,648 parameters** (~217 KB f32).
Training uses manual backpropagation + Adam and runs natively in about **97 s** for
160,000 steps on an M4.

## Build and test

Requires Blood (`~/.blood/bin/blood`), `wasm-ld` only for wasm targets, and Bun for
the corpus extraction script.

```sh
sh research/train/blood/build.sh
```

`build.sh` extracts the 614 unique tweets from `research/corpus/anomaly-tweets.jsonl`
into `data/tweets.txt`, runs `blood load`, `blood test`, `blood check`, `blood lint`,
and builds the native `tweed_train` binary.

## Train

```sh
cd research/train/blood

# small default model: 20,784 params, ~0.6 s for 4,000 steps
./tweed_train train data/tweets.txt model.bin 4000 4 16 8 48 0.004 1

# larger config used for the sample run below
./tweed_train train data/tweets.txt model96.bin 160000 8 24 12 96 0.003 1
```

Positional arguments for `train`:

```
train <data> <out> [steps] [batch] [window] [emb] [hidden] [lr] [seed]
```

`data` is newline-separated tweets. Each line is a document; newline is the stop
byte at sampling time.

## Sample

```sh
./tweed_train sample model96.bin "
" 10 140 0.8 3
```

Positional arguments for `sample`:

```
sample <model> [prompt] [n] [max_new] [temp] [seed]
```

`temp 0` is greedy decoding; a prompt ending in a newline asks the model to start
a fresh tweet.

## Measured

| config | params | steps | time | eval loss |
| --- | ---: | ---: | ---: | --- |
| window 16, emb 8, hidden 48 | 20,784 | 4,000 | 0.6 s | 5.55 -> 3.60 |
| window 24, emb 8, hidden 64 | 31,040 | 40,000 | 12.4 s | 5.53 -> 3.07 |
| window 24, emb 12, hidden 96 | 55,648 | 160,000 | 97.1 s | 5.52 -> 2.21 |

The trainer is real (a synthetic single-line corpus overfits to loss 0.0005 and
reproduces it exactly), but the fixed 24-byte MLP still produces word-salad at
this capacity: it learns spelling and local word shapes, not long-range tweet
coherence. The next model step is a small recurrent or attention block, or a
word/subword tokenizer, while keeping the same Blood training loop and Adam.

## Files

- `main.blood` — model, forward/backward, Adam, save/load, sampling, CLI.
- `main_tests.blood` — softmax, forward, backprop-lowers-loss, context, sampling tests.
- `prep_corpus.ts` — extracts `data/tweets.txt` from the committed tweet corpus.
- `build.sh` — test/check/lint/build gate.
