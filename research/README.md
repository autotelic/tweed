# Tiny browser model — research notes

The goal is one small local model that does two narrow jobs and runs comfortably inside the
Chrome extension:

1. **gist** — the last turn of a pi/opencode session → 1–2 sentences of “what is it waiting on?”
2. **tweet** — a gist/spark → one funny post in the Anomaly/OpenCode voice.

Not a general assistant. One character, two tasks.

## What we measured

`research/browser-test/index.html` runs a real Transformers.js pipeline on WebGPU.

| Model | Browser result |
| --- | --- |
| `onnx-community/granite-4.0-350m-ONNX-web` | loaded on WebGPU, 48 new tokens in **1.765s** |
| `onnx-community/Qwen3.5-0.8B-ONNX` | failed: Transformers.js `Unsupported model type: qwen3_5` |
| `onnx-community/Qwen3-0.6B-ONNX` | failed: ONNX Runtime `Aborted()` on WebGPU and WASM |

Granite's first output was generic (“Sorry, I encountered an unexpected side effect…”), which
is expected from the un-finetuned instruct model. The point of the run was size/runtime, and it
passes that comfortably.

## Shortlist

| Model | Params | Browser weights | Training path | License |
| --- | --- | --- | --- | --- |
| **Granite 4.0 350M** | 350M | ONNX-web, measured | PyTorch MPS + PEFT/TRL, or Unsloth | Apache 2.0 |
| Gemma 3 270M IT | 270M | ONNX community | MLX / Unsloth / PEFT | Gemma |
| SmolLM2 360M Instruct | 360M | ONNX, proven | MLX / PEFT | Apache 2.0 |
| Qwen3 0.6B | 600M | ONNX (failed here) | MLX / Unsloth | Apache 2.0 |
| Qwen3.5 0.8B | 800M | ONNX, not yet in Transformers.js | MLX (supported) | Apache 2.0 |
| LFM2.5 350M | 350M | ONNX | unclear | LFM license |
| Inkling 2 Mini Base | 26.4B | no | Tinker or GPU | Apache 2.0 |

## Recommendation

**Granite 4.0 350M** as the first student.

- It is the smallest candidate that is both modern and proven in this browser at a useful
  speed (1.8s for a short generation).
- Apache 2.0, so the trained artifact is easy to keep.
- It has ONNX-web weights already, which means the extension can load it with the same
  Transformers.js pipeline we measured — no MLC/WebLLM conversion.
- It is small enough to fine-tune on the Mac with PyTorch MPS + LoRA, then merge and export to
  ONNX with Optimum. If MPS training is too slow or awkward, a one-off Unsloth run on a GPU is
  the fallback.

Gemma 3 270M is the ultra-tiny fallback if 350M feels heavy. SmolLM2 360M is the conservative
“we know this trains” fallback. Qwen3 0.6B is the choice only if its ONNX path is fixed; it
failed in this browser build. Qwen3.5 0.8B is trainable with MLX but not yet loadable by
Transformers.js.

## Data plan

Two datasets, shared base, separate task tags or LoRAs:

- **gist**: local pi/opencode sessions (we already have thousands). Input is the last user ask,
  last assistant turn, last tool/error. Output is a short “waiting on…” gist. Teacher-label a
  few thousand and filter for faithfulness.
- **tweet**: the Anomaly/OpenCode affiliate corpus. For each real tweet, generate a neutral
  gist, then train gist → real tweet. Add synthetic session→gist→tweet triples, filtered with
  the voice gate / human-vs-AI detector from the Inkling work.

Hold out whole authors and whole weeks for evaluation. Compare blind against the current 7B
Ollama writer.

## Browser shape

- An **offscreen document** or extension page owns the model; the content script talks to it
  over `chrome.runtime`.
- Cache the ONNX weights in the extension's storage / Cache API.
- Load `onnx-community/granite-4.0-350m-ONNX-web` with `dtype: "q4", device: "webgpu"`;
  fall back to WASM only for debugging.
- The bridge remains the scheduler/state owner; the browser model only does gist/tweet
  inference.

## gpu-lexer as a reference

`vercel-labs/gpu-lexer` is a useful proof of the opposite extreme: 50,681 weights at five bits,
a 24.6 KiB package, and a WebGPU runtime for one narrow task (syntax spans). It is not a text
generator, but it shows the shape: a tiny learned model, a hand-written GPU kernel, no general
LLM. If the 350M student is too heavy later, a task-specific GPU model for the gist side is the
next size down.

## Next

1. Collect the affiliate tweet corpus.
2. Build the gist dataset from local sessions.
3. Train a Granite 350M LoRA on MPS.
4. Export q4 ONNX and load it in the extension offscreen document.
