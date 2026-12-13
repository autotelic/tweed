# tweed browser-runtime benchmark

Generated: 2026-12-13T00:55:59.344Z

Browser: Chrome/157.0.8103.78 (/Users/togmund/.cache/puppeteer/chrome/mac_arm-157.0.8103.78/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing)
Headless: true · runs per config: 3 · server: http://127.0.0.1:4173
WebGPU adapter: {"vendor":"apple","architecture":"metal-3","device":"","description":""}
fp16: true · crossOriginIsolated: true

Cold = empty Cache API/OPFS + `cache: no-store`. Warm = same browser profile, weights read
through the runtime Cache API. Generation uses 60 forced new tokens (min_new_tokens = 60), so
the sample text after EOS is not meaningful; timing is.

| surface | model | dtype | task | requested | actual | cold load | warm load | warmup | TTFT | 60 tok | tokens | cache |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| standalone page | tweed-smol-sparks | q4f16 | write | webgpu | webgpu | 2281 ms | 1838 ms | 911 ms | 190 ms | 5804 ms | 60 | cache-api |
| standalone page | tweed-smol-sparks | q8 | write | webgpu | webgpu | 5095 ms | 2338 ms | 2736 ms | 920 ms | 14356 ms | 60 | cache-api |
| standalone page | tweed-smol-sparks | q4f16 | write | wasm | wasm | 2856 ms | 2183 ms | 2142 ms | 850 ms | 11608 ms | 60 | cache-api |
| standalone page | tweed-smol-sparks | q8 | write | wasm | wasm | 2712 ms | 1449 ms | 877 ms | 517 ms | 2385 ms | 60 | cache-api |
| standalone page | SmolLM2-360M-Instruct-ONNX | q4f16 | write | webgpu | webgpu | 1860 ms | 736 ms | 283 ms | 73 ms | 1114 ms | 60 | cache-api |
| standalone page | SmolLM2-360M-Instruct-ONNX | q8 | write | wasm | wasm | 1571 ms | 1569 ms | 1200 ms | 858 ms | 3717 ms | 60 | cache-api |
| extension page | tweed-smol-sparks | q4f16 | write | webgpu | webgpu | 6127 ms | 9318 ms | 868 ms | 175 ms | 5722 ms | 60 | cache-api |
| extension page | tweed-smol-sparks | q8 | write | webgpu | webgpu | 9541 ms | 7321 ms | 2679 ms | 665 ms | 13764 ms | 60 | cache-api |
| extension offscreen | tweed-smol-sparks | q4f16 | write | webgpu | webgpu | 8698 ms | 7111 ms | 731 ms | 156 ms | 5710 ms | 60 | cache-api |
| extension offscreen | tweed-smol-sparks | q8 | write | webgpu | webgpu | 11686 ms | 9835 ms | 2666 ms | 728 ms | 14841 ms | 60 | cache-api |

## Errors

- standalone q4f16/webgpu: cold ok; warm ok
- standalone q8/webgpu: cold ok; warm ok
- standalone q4f16/wasm: cold ok; warm ok
- standalone q8/wasm: cold ok; warm ok
- standalone q4f16/webgpu: cold ok; warm ok
- standalone q8/wasm: cold ok; warm ok
- extension page q4f16/webgpu: cold ok; warm ok
- extension page q8/webgpu: cold ok; warm ok
- extension offscreen q4f16/webgpu: cold ok; warm ok
- extension offscreen q8/webgpu: cold ok; warm ok

## Samples (warm)

- standalone page q4f16/webgpu: ``
- standalone page q8/webgpu: `wips deleted a branch in my github repo that existed only once for one case, one use, and it's gone.`
- standalone page q4f16/wasm: `@jlongster\n deleted a "branch" in my repository for one exact instance of one case.`
- standalone page q8/wasm: `@jlongster\n deleted a branch in my github repo for just one case.`
- standalone page q4f16/webgpu: ``
- standalone page q8/wasm: `deleted a branch that existed for exactly one case. one. single-use branch. gone.`
- extension page q4f16/webgpu: ``
- extension page q8/webgpu: `wips deleted a branch in my github repo that existed only once for one case, one use, and it's gone.`

## Auto fallback probe (q4f16 WebGPU → q8)

- cold start 9414 ms; ok; loaded q8/wasm in 2453 ms; output `@jlongster
 did you know i can delete a branch in github? 

it's really easy, just type "delete" followed by the name of`
- warm start 5700 ms; ok; loaded q8/wasm in 1401 ms; output `@jlongster
 did you know i can delete a branch in github? 

it's really easy, just type "delete" followed by the name of`

## Bundle

- tweed-runtime.js: 0.5 MB (map 2.3 MB)
- ORT assets: ort-wasm-simd-threaded.asyncify.mjs 0.1 MB, ort-wasm-simd-threaded.asyncify.wasm 26.9 MB
- total: 29.7 MB

## Harness errors

none
