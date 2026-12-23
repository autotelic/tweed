#!/bin/sh
# Build, test, and run the Blood tweet-model trainer.
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/lld/bin:$HOME/.blood/bin:$PATH"

blood load .
blood test .
blood check .
blood lint .
blood build tweed_train.main -o tweed_train
mkdir -p data
./tweed_train prep ../../corpus/anomaly-tweets.jsonl ../../corpus/fun-handoff-posts.txt data
if [ -f ../../data/mlx-fun/train.jsonl ] && [ -f ../../data/mlx-fun/valid.jsonl ]; then
  ./tweed_train prep-sessions ../../data/mlx-fun/train.jsonl ../../data/mlx-fun/valid.jsonl data
fi
mkdir -p data/judged
./tweed_train prep-sessions-judged ../../corpus/handoff-judged.jsonl data/judged
mkdir -p data/punch
./tweed_train prep-punchlines ../../corpus/punchline-pairs.jsonl data/punch
mkdir -p data/comb
./tweed_train prep-punchlines ../../corpus/punch-combined-train.jsonl data/comb
mkdir -p data/punch-action
./tweed_train prep-punchlines-action ../../corpus/punchline-pairs.jsonl data/punch-action
mkdir -p data/post
./tweed_train prep-post-pairs ../../corpus/post-pairs.jsonl data/post
./tweed_train prep-pretrain data/punch/punch-vocab.txt ../../corpus/teacher-posts-all.txt data/punch/punch-pretrain-all.u16
./tweed_train train-ngram ../../corpus/punch-safe-train.jsonl data/comb/punch-vocab.txt data/comb/ngram.bin
if [ -f ../../../models/session-gru.bin ] && [ -f ../../../models/session-vocab.txt ]; then
  ./tweed_train gen-negatives ../../../models/session-gru.bin ../../../models/session-vocab.txt ../../corpus/handoff-judged.jsonl data/gen-negatives.jsonl 300 0.8 3
fi
./tweed_train train-ranker ../../corpus/handoff-judged.jsonl data/ranker.bin 30 7 data/gen-negatives.jsonl
cat ../../corpus/punch-ranker-aug-train.jsonl ../../corpus/punch-combined-eval.jsonl > data/comb/ranker-aug-all.jsonl
./tweed_train train-punch-ranker data/comb/ranker-aug-all.jsonl data/comb/punch-ranker.bin 25 7
cat ../../corpus/punch-combined-train.jsonl ../../corpus/punch-combined-eval.jsonl > data/comb/context-all.jsonl
./tweed_train train-context-ranker data/comb/context-all.jsonl data/comb/punch-vocab.txt data/comb/context-ranker.bin 30 7
./tweed_train train-context-linear data/comb/context-all.jsonl data/comb/punch-vocab.txt data/comb/punch-ranker.bin data/comb/context-linear.bin 20 7
