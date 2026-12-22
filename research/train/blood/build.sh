#!/bin/sh
# Build and test the Blood tweet-model trainer.
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/lld/bin:$HOME/.blood/bin:$PATH"

bun run prep_corpus.ts
blood load .
blood test .
blood check .
blood lint .
blood build tweed_train.main -o tweed_train
