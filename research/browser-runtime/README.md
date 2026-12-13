# Browser writer prototype — results and conclusion

Status: prototype only. **Do not wire this into tweed.** The browser transformer is a dead end
for the product; the bridge-side zero-model path already produces the feed in ~1.3 s.

Measured on a Mac (Apple GPU, Metal 3), Chrome for Testing 157 / Chrome 158, headless, with the
bundled runtime and the SmolLM2-360M `tweed-smol-sparks` fine-tune. Full data:
`results/latest.json` and `results/latest.md`.

## What was built

- `dist/tweed-runtime.js` — bundled Transformers.js 4.3.2 + onnxruntime-web 1.31, no CDN imports.
- `dist/ort/ort-wasm-simd-threaded.asyncify.{mjs,wasm}` — the ORT WASM/JSEP assets used by both
  the WebGPU and WASM execution providers.
- Same-origin extension page and `chrome.offscreen` prototype (`extension/`) with a
  `tweed:write` / `tweed:gist` message API.
- Cache API and OPFS weight caches, progress events, and a fallback probe that catches degenerate
  warmups and retries q8.
- Task-tagged prompts: `[gist] <session digest>` and `[write] <spark>`.

## Measured results

Bundle payload: **0.52 MB JS (+2.3 MB map) + 26.86 MB ORT WASM = 29.7 MB**. The earlier
58 MB build also shipped an unused 28 MB jsep pair; that pair was removed. This is still far too
large for a background feature, and it is 29.7 MB before any model weights.

| Surface | Model / dtype / device | Cold load | Warm load | TTFT | 60 tokens | Quality |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| standalone | tweed q4f16 / WebGPU | 2281 ms | 1838 ms | 190 ms | 5804 ms | **empty / token soup** |
| standalone | tweed q8 / WASM | 2712 ms | 1449 ms | 517 ms | **2385 ms** | coherent |
| standalone | tweed q4f16 / WASM | 2856 ms | 2183 ms | 850 ms | 11608 ms | coherent, slow |
| standalone | tweed q8 / WebGPU | 5095 ms | 2338 ms | 920 ms | 14356 ms | coherent, very slow |
| extension page | tweed q4f16 / WebGPU | 6127 ms | 9318 ms | 175 ms | 5722 ms | **empty / token soup** |
| extension offscreen | tweed q4f16 / WebGPU | 8698 ms | 7111 ms | 156 ms | 5710 ms | **empty / token soup** |
| extension offscreen | tweed q8 / WASM | — | 8435 ms preload | 783 ms | 2542 ms | coherent |
| auto fallback | q4f16 WebGPU → q8 WASM | 9414 ms total | 5700 ms total | — | — | q8 WASM selected |

Cold = empty Cache API/OPFS, `cache: no-store`. Warm = cached weights. Generation forces 60
tokens, so the sample text after EOS is not meaningful; quality is the separate greedy 40-token
sample in `results/latest.md`.

## The failure that matters

- **WebGPU q4f16 does not hang; it silently produces garbage.** It completes without an error
  and returns an empty string or punctuation soup (`2)/A:@<;>A&:+=1>>>@)$4),<"7@2<"$B<?,-;?6!`).
  This reproduces with both the fine-tune and the stock `onnx-community/SmolLM2-360M` q4f16 on
  Chrome 157 and 158, so it is an ORT-web/Metal q4f16 path problem, not our export.
- **The usable path is q8 on WASM**: ~2.4 s for 60 tokens, coherent output, warm load 1.4 s.
  q8 on WebGPU is coherent but ~14 s for 60 tokens, slower than WASM.
- **q4f16 on WASM is coherent but slow** (~11.6 s for 60 tokens), so the runtime's automatic
  fallback skips it and goes q4f16 WebGPU → q8 WASM.
- The full auto path still takes 5.7–9.4 s to first useful output because it loads q4f16, detects
  the degenerate warmup, discards it, and reloads q8.
- The task tags work, but the current LoRA was not trained with them and sometimes echoes
  `[write]`; the runtime strips it. A retrain with tagged data would be needed for real use.

## Why it is a dead end for tweed

1. **Latency:** the bridge-side zero-model path does the whole feed in ~1.3 s. The browser writer
   needs ~6–9 s for startup plus generation, even when cached and even in the best case.
2. **Size:** 29.7 MB of runtime assets, plus 300–650 MB of weights cached on disk, to replace a
   call that already exists server-side.
3. **Reliability:** the fast WebGPU q4f16 path produces invalid text; the reliable q8 WASM path is
   slower than the bridge and consumes a worker/offscreen document for seconds per post.
4. **Quality:** the fine-tune's output on real sparks is not better than the bridge writer, and
   the tagged-task format needs another training round.

**Conclusion:** stop the browser-runtime work. Keep the bridge-side writer. If a local browser
model is ever revisited, it should be a much smaller task-specific model with a verified WebGPU
kernel path, not a 300M transformer in an extension.

## Files

- `src/runtime.js` — writer, caches, capability probe, task prompts, fallback/quality guard.
- `scripts/build.mjs` — esbuild bundle + ORT asset copy.
- `scripts/bench-chrome.mjs` — cold/warm/TTFT/60-token harness, extension + offscreen modes.
- `scripts/export-q4f16.py` — MatMulNBits 4-bit + fp16 export of the fine-tune.
- `extension/` — loadable MV3 prototype (`manifest.json`, background, offscreen, popup).
- `results/latest.md` — the combined measured run.

Commands, for the record only:

```sh
cd research/browser-runtime
npm install
node scripts/fetch-models.mjs --model smollm2
node scripts/prepare-local-model.mjs --extension
node scripts/build.mjs
node scripts/serve.mjs            # http://127.0.0.1:4173/
node scripts/bench-chrome.mjs --extension --runs=3
```
