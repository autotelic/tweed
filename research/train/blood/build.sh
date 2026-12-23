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
./tweed_train train-ranker ../../corpus/handoff-judged.jsonl data/ranker.bin 30 7
