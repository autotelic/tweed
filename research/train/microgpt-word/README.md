# microGPT-Blood — word-level Tweed adaptation

Derived from `vixhal-baraiya/microgpt-blood` (MIT, see LICENSE/../microgpt/LICENSE).
The upstream char-level tokenizer is replaced with fixed word ids from
`models/punch-vocab.txt`, input from `punch-*.u16` token streams, masked
continuation loss after the header separator, and prompt-continuation sampling.
Model: 1 layer, 4 heads, 16-wide embeddings, BLOCK_SIZE 96, vocab 2048 (~80k
params, ~320 KB).

## Benchmark (not promoted)

Trained 20,000 steps on `research/train/blood/data/comb/punch-train.u16` (3,815
prompt+SEP+punchline sequences, 9.0 s) and sampled the 51 promotion prompts:

- 51 samples: only **21 nonempty**; many are blank or just `.`
- nonempty examples: `the logs, or I keep.` (truncated/generic)
- loss reached ~2.9; model often emits EOL immediately or fragments.

The word-level microGPT prototype does not clear the grounded/funny/context-fit
rubric and is **not promoted**; the shipped slot-frame generator remains live.
To make a neural generator viable here would need a larger/multi-layer model,
more training steps, and likely retrieval/constrained decoding rather than this
1-layer 80k-param prototype.
