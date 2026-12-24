# microGPT-Blood

The most atomic way to train and inference a GPT in pure, dependency-free
[Blood](https://github.com/anomalyco/blood).

A character-level transformer with forward pass, backprop, Adam and
sampling, in one Blood file with nothing beyond `std`. It trains on ~32k
names in under a second and generates new ones.

## Build and run

Needs Blood 0.0.22 and Clang 16+.

```bash
blood build --lto full -o microgpt
./microgpt
```

Or run it on any corpus with one item per line:

```bash
./microgpt data/names.txt
```

```
step 19800 / 20000 | loss 2.4553  (avg 2.2290)
step 19900 / 20000 | loss 2.3410  (avg 2.2441)
step 20000 / 20000 | loss 2.3495  (avg 2.2288)

inference
sample  1: leyley
sample  2: marrie
sample  3: nayan
sample  4: sayley
sample  5: azari
sample  6: shayan
sample  7: avian
sample  8: amari
sample  9: adela
sample 10: nackyn
  blood fp32+SIMD       10036060 tok/sec
```

## Test

```bash
blood test
```

The tests check every matrix's gradient against finite differences, and the
decoder's logits against the training forward pass.

## Notes

The model has 4192 parameters: one layer, four heads, 16-wide embeddings and a
16-character context. Any byte can be a character, and lines can be any length.

It decodes about 10 million tokens per second on one thread of an Apple M5 Pro.
[docs/PERFORMANCE.md](docs/PERFORMANCE.md) explains how.

## Layout

- `src/`: the program and its tests
- `data/`: the names it trains on
- `docs/`: how the decoder gets its speed

## License

MIT

## Tweed adaptation (not promoted)

This copy adapts microGPT-Blood to Tweed's heavy/context-conditioned punchline
task: `BLOCK_SIZE=96` (384-wide attention buffer), prompt-conditioned corpus lines
`label|keywords|punchline`, masked loss on the continuation after the second `|`,
and prompt-continuation sampling. Trainer benchmark (`../../corpus/microgpt-train.txt`,
3,815 lines, 7,360 params, 10,000 steps, 1.5s):

- internal rubric v3 on 51 held-out/uncovered states: context_fit 1.0,
  grounded 1.24, funny 1.67, tweet_like 5.0, **0/51 pass**
- outputs are character-level gibberish (`the bing rergas a lomer winger...`).

The 4k-parameter char-level transformer can model short names but not grounded
English punchlines; this experiment is **not promoted**. The shipped tiny
generator remains the slot-frame context generator.
