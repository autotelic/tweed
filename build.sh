#!/bin/sh
# Build, test, and install the Blood bridge binary at bin/tweed.
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/lld/bin:$HOME/.blood/bin:$PATH"

cd src
blood load .
blood test .
blood check .
blood lint .
mkdir -p ../bin
blood build tweed.main -o ../bin/tweed
