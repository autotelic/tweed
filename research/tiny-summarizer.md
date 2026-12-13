# Tiny turn → spark: models, data, and the export cliff

Status: research memo. No product code changed, nothing committed. Measurements taken on this
Mac (Apple M4, 24 GB) in Chrome with WebGPU on 2026-12-12. Scope: the **gist** side — last 2–3
turns of a pi/opencode session → an 8–18 word spark. The spark → tweet side is covered separately
in [`tiny-writer.md`](./tiny-writer.md).

## TL;DR

- The task is narrow but **faithfulness-heavy**: name the concrete thing that happened or is
  blocked, plus the attitude, in 8–18 words. It is closer to extraction/compression than to
  creative writing.
- The bottleneck is **not model quality**. It is (a) supervised data that matches what the
  extension actually sees, and (b) a reproducible fine-tune → ONNX → Transformers.js path.
- **Most shippable today: SmolLM2-360M-Instruct.** Llama architecture, so PEFT/MPS, stock
  Optimum export, and Transformers.js 4/WebGPU are all verified here. 272 MB q4f16, Apache 2.0,
  8K context. Zero-shot gist is empty, so this is a data problem, not a no-training option.
- **Best zero-shot gist: Granite 4.0 350M.** It produced a coherent, on-point gist from the same
  prompt. Apache 2.0, 350 MB q4f16, 32K context. But stock Optimum **cannot export**
  `granitemoehybrid` (measured `ValueError`), so fine-tuning it means a custom ONNX export spike.
- **Fastest: LFM2.5-350M.** 255 MB q4f16, 0.3–0.4 s for a short generation, 32K context. But
  Optimum has no `lfm2` config; Liquid's own exporter targets ORT GenAI, not Transformers.js.
  The browser-loadable ONNX is onnx-community's separate conversion.
- **True tiny: SmolLM2-135M.** 117 MB q4f16, same verified export path, Apache 2.0. Zero-shot is
  weak; it is a size-floor challenger, not a ship candidate until a bake-off.
- **Recommendation:** start with **SmolLM2-360M** as the single base for gist + writer, with
  **Granite 350M** as the quality fallback *if* the custom export is solved, and **SmolLM2-135M**
  as the size-floor experiment. Do not train LFM2.5/Granite first and discover the export gap later.

## What I measured in the browser

Same page, same 3-turn sample, chat template, greedy decode, 40–48 new tokens (T5 ran 40;
decoder-only models ran 48). `measure.html` is in `research/browser-test/`. Load times include
the weight download on a cold run; warm loads were 1.3–4.3 s. One sample per model — a smoke test,
not a quality benchmark.

| Model | dtype | Weights | Load | Gen (40–48 tok) | Zero-shot output |
| --- | --- | ---: | ---: | ---: | --- |
| Granite 4.0 350M | q4f16 / WebGPU | 350 MB | 18.1 s cold | 1.35 s | coherent 23-word gist; names the daemon, 16 hours, stale PID |
| LFM2.5-350M | q4f16 / WebGPU | 255 MB | 36.2 s cold / 1.3 s warm | 0.38 s | `stale` (one word) |
| SmolLM2-360M | q4f16 / WebGPU | 272 MB | 17.0 s cold | 2.21 s | empty assistant turn |
| SmolLM2-135M | q4f16 / WebGPU | 117 MB | 3.5 s warm | 1.83 s | empty assistant turn |
| SmolLM2-135M | q4 / WebGPU (v3) | 181 MB | 15.6 s cold | 2.46 s | echoed the prompt; no gist |
| Gemma 3 270M IT | q4f16 / WebGPU | 273 MB | 2.5 s warm | 1.31 s | code-fence collapse |
| Qwen3-0.6B | q4f16 / WebGPU | 570 MB | 30.6 s cold | 5.07 s | chain-of-thought, no gist |
| Flan-T5-small | q4f16 / WebGPU | 100 MB | 7.3 s warm | 12.65 s | empty |

Runtime notes that matter:

- **Use Transformers.js 4.3.2+, not 3.x.** On v3, Gemma 270M failed with numeric ONNX Runtime
  errors on both WebGPU and WASM for q4 and q4f16; SmolLM2 q4f16 also failed (WebGPU numeric
  error; WASM rejects fp16 input). On v4.3.2 all three loaded. The repo's existing Granite test
  pinned `@3`; that is now the wrong baseline.
- **q4f16 is WebGPU-only.** WASM fails with `Unexpected input data type. Actual: tensor(float16),
  expected: tensor(float)`. Keep a q8 or q4 WASM fallback.
- Cold load is dominated by the download. A 117 MB model is not automatically a 117 MB
  install: plan for Cache API / `unlimitedStorage`, a progress UI, and offline reuse.
- The local SmolLM2 ONNX export has `chat_template: null` in `tokenizer_config.json`, while the
  remote onnx-community repo has the correct template. Check this on every export; the writer
  currently works around it with a hand-built `<|im_start|>` prompt.

## Shortlist

Sizes are actual ONNX graph + external data from the Hugging Face API, decimal MB.
`q4f16` = 4-bit MatMul + fp16; `q8` = `model_quantized.onnx`; `q4` keeps more fp32 state and is
often larger. Readiness: ✅ measured in this browser; ◐ loads/reported but quality untested;
⚠️ measured failure or disqualified.

| Model | Params | q4f16 / q8 / q4 (MB) | Browser | License | Train + export |
| --- | ---: | --- | --- | --- | --- |
| **SmolLM2-360M-Instruct** | 362M | 272 / 363 / 387 | ✅ q4f16 WebGPU; q8 WASM proven in repo | Apache 2.0 | PEFT/MPS proven; **stock Optimum export verified**; MLX `llama` |
| **SmolLM2-135M-Instruct** | 135M | 117 / 136 / 181 | ✅ q4f16 WebGPU; q8 untested here | Apache 2.0 | same as above; cheapest end-to-end path |
| **Granite 4.0 350M** | 352M | 350 / — / 576 | ✅ q4f16 and q4 WebGPU | Apache 2.0 | PEFT/MPS adapter exists; **stock Optimum fails**; needs custom export |
| **LFM2.5-350M** | 354M | 255 / 510 / 294 | ✅ q4f16 WebGPU; `lfm2` in Transformers.js 4 | LFM Open License 1.0; commercial <$10M revenue | PEFT/MPS or MLX `lfm2`; **no stock Optimum**; Liquid exporter is ORT GenAI, not Transformers.js |
| Gemma 3 270M IT | 268M | 273 / 545 / 323 | ✅ q4f16 WebGPU on v4; v3 failed | Gemma Terms (custom, gated) | PEFT/MLX `gemma3_text`; Optimum config exists (not run) |
| Qwen3-0.6B | 752M | 570 / 618 / 919 | ✅ v4; over budget | Apache 2.0 | Optimum config exists; exclude on size |
| Flan-T5-small | 77M | 100 / 95 / — | ✅ but 12.6 s / 40 tokens | Apache 2.0 | Optimum T5; seq2seq; 512-token practical input |
| DistilBART-CNN-6-6 | 306M | 310 / — / — | not tested; 1K context | Apache 2.0 | Optimum BART; exclude on size/speed |

Notes:

- Qwen3's name is misleading: **752M params**, 151K vocab, 570 MB q4f16. It is not a tiny model
  for a browser extension.
- Gemma 3 270M is **170M embedding table / ~100M transformer**. For an English coding-agent task
  the 256K vocab is mostly dead weight, and our zero-shot test collapsed. It is not recommended
  without a SFT bake-off.
- LFM2.5 is 354M dense, 16 layers (10 conv + 6 attention), 32K context per the card. It is the
  fastest model tested, but the license threshold is a product decision.
- Granite 4.0 350M is a hybrid Mamba-2/transformer (`granitemoehybrid`), 32K context. The
  onnx-community q4 is 576 MB, so there is no cheap WASM fallback.

## The export cliff (the most important finding)

The browser models that look best are **prebuilt ONNX artifacts**, not necessarily fine-tunable
into new browser artifacts with the standard toolchain.

Installed here: `optimum 2.1.0` + `optimum-onnx 0.1.0` (the same pin as the official
`onnx-community/convert-to-onnx` Space). Its model configs include Llama, Gemma3Text, Qwen3, T5,
and BART. They do **not** include `lfm2` or `granitemoehybrid`.

Measured:

```text
# SmolLM2 (Llama) — succeeds
optimum-cli export onnx --model model-smol-sparks/merged --task text-generation /tmp/tweed-smol-onnx
# -> exported model.onnx (1.3 GB fp32; quantize after export)

# Granite (granitemoehybrid) — fails
optimum-cli export onnx --model model/merged --task text-generation /tmp/tweed-granite-onnx
# ValueError: Trying to export a granitemoehybrid model, that is a custom or unsupported
# architecture, but no custom onnx configuration was passed as `custom_onnx_configs`.
```

What this means:

- **SmolLM2 and Gemma are the low-risk self-training bases.** SmolLM2 export is verified
  end-to-end in this repo. Gemma3 has an Optimum config, but I did not run the export.
- **LFM2.5 and Granite need an export spike before training.** For LFM2.5, Liquid's
  [`Liquid4All/onnx-export`](https://github.com/Liquid4All/onnx-export) produces ORT GenAI
  artifacts; Liquid's own docs say those are not loadable by Transformers.js and that browser
  demos use separate exports. The onnx-community LFM2.5 repo is that separate browser export.
  For Granite, the installed Optimum has no hybrid config and there is an open PyTorch ONNX
  issue for the architecture. A custom `OnnxConfig` / model patch is real work, not a flag.
- **This corrects a claim in `tiny-writer.md`.** That memo lists “Optimum ONNX” as LFM2.5's
  training path. It is not stock-supported. If the team standardizes on LFM2.5 for the writer,
  the export spike is a prerequisite for both tasks. Otherwise SmolLM2-360M is the lower-risk
  single base.
- If the spike succeeds, the rest is standard: merge LoRA → export with KV cache → MatMulNBits
  4-bit (block 32, symmetric) + fp16 cast for q4f16 → validate in Transformers.js 4 on WebGPU.

## Data: what to train on, and what not to trust

The product's real input is already defined by the collectors: up to four recent turns, text
sliced to 600 chars (tool results to 400) in `src/state/opencode.ts` and `src/state/pi.ts`. Train
on that view, not on full transcripts, or the model will learn a distribution the extension never
serves.

| Source | What it gives | License | Use |
| --- | --- | --- | --- |
| Local pi/opencode sessions | exact input distribution; titles, last text, last tool, recent turns | internal user data | primary SFT and held-out eval; scrub secrets |
| [SWE-smith trajectories](https://huggingface.co/datasets/SWE-bench/SWE-smith-trajectories) | multi-turn real agent trajectories (`tool`, `xml`, `ticks` splits; sample inspected: 49 messages) | MIT | bootstrap thousands of turn→gist labels with a teacher |
| [SWE-agent trajectories](https://huggingface.co/datasets/nebius/SWE-agent-trajectories) | SWE-agent runs with target, trajectory, exit status, patch | CC-BY-4.0 | bootstrap; attribution required |
| [OpenHands SFT trajectories](https://huggingface.co/datasets/SWE-Gym/OpenHands-SFT-Trajectories) | OpenHands agent turns | MIT | bootstrap; different tool vocabulary |
| [Agent memory compaction](https://huggingface.co/datasets/rmems/agent-memory-compaction-trajectories) | compaction scenarios with concise outcomes | Apache 2.0 | style/negative examples for “what survived compaction” |
| [DialogSum](https://huggingface.co/datasets/knkarthick/dialogsum) | 13K dialogue→summary pairs | CC BY-NC-SA 4.0 | research only; **not shippable** |
| [SAMSum](https://huggingface.co/datasets/knkarthick/samsum) | messenger dialogue summaries | CC BY-NC-ND 4.0; original Samsung repo now 401/gated | avoid; NC + no-derivatives |
| [smoltldr](https://huggingface.co/datasets/mlabonne/smoltldr) / [TLDR](https://huggingface.co/datasets/CarperAI/openai_summarize_tldr) | Reddit post→TL;DR, 2K/117K rows | no license metadata | recipe precedent only; do not ship |
| [CNN/DailyMail](https://huggingface.co/datasets/abisee/cnn_dailymail) | news→summary | Apache 2.0 | legally clean but wrong domain; weak fit |
| [XSum](https://huggingface.co/datasets/EdinburghNLP/xsum) | BBC news→one-sentence summary | unknown | avoid |

Licensing cautions:

- A dataset's MIT/Apache tag covers the uploader's compilation, not necessarily the underlying
  text. Agent traces may contain code, paths, tokens, customer names, or secrets. Scrub before
  training and never redistribute raw sessions.
- SAMSum and DialogSum are noncommercial; SAMSum is also no-derivatives. Do not ship a model
  trained on them without legal review. The same applies to the unlicensed TLDR/smoltldr data
  behind the public LFM2.5 summarization runs.
- SWE-smith (MIT) is the cleanest bootstrap corpus. Its “messages” field is actual agent turns,
  which is the right shape for this task.

## Recipe

1. **Freeze a 100-example eval set first.** 50 held-out local sessions (by project and week),
   30 SWE-smith/OpenHands traces, 20 hand-written “gold” sparks. Include the ugly cases: stale
   locks, flaky tests, merge blocked on review, a tool that returned nothing.
2. **Define the target.** 8–18 words, lowercase, one concrete detail (file, command, error code,
   tool name, number) plus the stance. Examples:
   - `factory daemon dead 16 hours; the 03:00 deploy unloaded it and never reloaded` (13)
   - `429 tests green, merge still blocked on review; tests were never the problem` (13)
   - `deleted a single-use branch that existed for exactly one case; no regrets` (12)
   Ban generic openings: “the agent is working on”, “encountered an issue”, “successfully
   completed”.
3. **Teacher-label in bulk.** For each trace, show the last 2–3 turns and ask for 3–5 candidates.
   Keep candidates that are 8–18 words, contain at least one entity from the input, and contain
   no banned phrase. Rank with a judge or a human; keep one winner per trace. 2–5K bootstrap
   examples is plenty for LoRA; 500–1000 real local sessions is the final SFT set.
4. **Train one base, two task tags.** Use `<gist>` and `<tweet>` (or two system prompts) in the
   same SFT run so the model shares the base and the voice. Start from the base and train both
   tasks together; don't stack a gist LoRA on the existing writer adapter without checking
   forgetting. If quality conflicts, train two LoRAs and merge separately; do not ship two
   300 MB bases without measuring the cost.
5. **LoRA.** r=16, alpha=32, dropout 0.05, all-linear, lr 1e-4–2e-4, 3 epochs, max length 1024,
   mask the prompt. The existing script's lr=1e-3 and 3 epochs on 579 pairs is too aggressive for
   this data size. PEFT/MPS is proven here for SmolLM2-360M and Granite (both adapters exist in
   `research/`).
6. **Export and smoke-test both dtypes.** q4f16 for WebGPU, q8 or q4 for WASM. Test in the
   actual extension context (same-origin offscreen, bundled Transformers.js), not only in a
   localhost page.
7. **Evaluate the pipeline, not just the gist.** Score blocker accuracy (does it name the actual
   thing being waited on?), entity fidelity, length compliance, human “would read” preference,
   and whether the downstream tweet still makes sense. A gist that is funny but loses the blocker
   is a product failure.

## Training on this Mac

- **PEFT + MPS** is the safest path: it is already working for SmolLM2-360M and Granite in this
  repo, and it produces a normal HF checkpoint that Optimum can consume (for Llama).
- **MLX-LM** has architecture code for `llama` (SmolLM2), `gemma3_text`, `lfm2`, and
  `granitemoehybrid`; LoRA/QLoRA and `mlx_lm.fuse` are available. I did not run an MLX LoRA here,
  so treat architecture presence as “supported in the repo”, not “verified on this task”.
  Use bf16 for training and fuse before exporting; don't try to export a quantized MLX
  checkpoint directly.
- **Unsloth on Apple Silicon** routes through MLX and its docs are still inconsistent; optional.
- For 135M, try LoRA r=32 or a short full fine-tune; the model is small enough. The risk is code
  vocabulary, not memory.

## Browser runtime shape

- Bundle `@huggingface/transformers` 4.3.2 and `onnxruntime-web`; MV3 CSP blocks the CDN import
  used by the research pages.
- Run the model in a same-origin offscreen document or the service worker. WebGPU in a
  cross-origin iframe is not reliably delegated.
- `dtype: "q4f16", device: "webgpu"` for the primary path; `q8`/`q4` + `device: "wasm"` fallback.
- Add `unlimitedStorage`, cache weights with the Cache API, show a first-run progress UI, and
  keep working offline after the download. Don't put 100–350 MB in the CRX.
- Validate the tokenizer chat template after every export. The local SmolLM2 ONNX export had
  `chat_template: null`; the remote repo did not. This is an easy silent failure.

## One-task precedents

- **[gpu-lexer](https://github.com/vercel-labs/gpu-lexer)** — MIT, 50,681 weights at five bits,
  24.6 KiB, a WebGPU syntax highlighter. The opposite extreme: a hand-written task model with no
  general LLM. Proof that the “one narrow task, tiny artifact” shape works, not a template for
  text generation.
- **Gemma 3 270M emoji translator** — Google's walkthrough fine-tunes a 270M model on a small
  dataset, quantizes it to <300 MB, and runs it in Transformers.js. The closest existence proof
  for one tiny task in the browser.
  [Blog](https://developers.googleblog.com/own-your-ai-fine-tune-gemma-3-270m-for-on-device/)
- **LFM2.5-350M GRPO summarization** — public MLX fine-tunes on `smoltldr`, with per-checkpoint
  G-Eval results (best faithfulness 0.902, pass rate 51.8% on 200 examples). Evidence that a
  350M model can learn TLDR-style compression; not evidence for agent-turn gists, and the data
  has no clear license.
  [Example checkpoint](https://huggingface.co/YuvrajSingh9886/LFM2.5-350M-grpo-summarization-quality-meteor)
- **SmolLM2-360M summarizer fine-tunes** exist, but check licenses: one popular checkpoint has
  no license metadata, another is Apache 2.0. Useful as baselines, not as drop-in products.
- **TinyStories** (1M–33M) shows tiny models can write coherent short text; it does not show they
  can faithfully compress a coding-agent turn.
- **Inkling v5 / distil-qwen3.5-4b-tweet-writer** (3.4–4B) are useful teachers/upper bounds, not
  browser models. See `tiny-writer.md`.

## Recommendation

**First choice: SmolLM2-360M-Instruct, q4f16, 272 MB.**

- It is the only candidate with a fully verified path on this machine: PEFT/MPS adapter exists,
  stock Optimum export succeeds, Transformers.js 4.3.2 loads it on WebGPU, Apache 2.0.
- 8K context is enough for the collector's four 600-char turns; 362M params should be enough
  capacity for 8–18 word compression, and it is the same base as the existing writer, so one
  model can carry both tasks with `<gist>` / `<tweet>` tags.
- Its zero-shot gist was empty in our smoke test, so the win must come from 500–1000 curated
  examples and a clean eval. That is the work anyway.

**Fallback: Granite 4.0 350M, q4f16, 350 MB.**

- Best zero-shot gist in the smoke test (coherent, named the daemon, the 16 hours, the stale
  PID), Apache 2.0, 32K context, and a PEFT adapter already exists in this repo.
- The catch is the export: stock Optimum refuses `granitemoehybrid` (measured). Choose it only
  if you are willing to do the custom ONNX export spike. If that spike succeeds, it may beat
  SmolLM2 on gist quality and is the safer license.

**Size-floor challenger: SmolLM2-135M, q4f16, 117 MB.**

- Same verified export path, Apache 2.0, 117 MB — the only way to get near a 100 MB download.
- Zero-shot is weak/empty, so train it on identical data and compare on the 100-example eval.
  Ship it only if it trails 360M by less than ~5% on blocker accuracy and human preference.

**One-base alternative: LFM2.5-350M, q4f16, 255 MB.**

- Fastest measured (0.3–0.4 s for a short generation), 32K context, and already the writer pick
  in `tiny-writer.md`. It becomes the best single-base option **if** the custom ONNX export is
  solved and the LFM Open License threshold (<$10M revenue) is acceptable. Until then, it is a
  prebuilt-ONNX model, not a trainable pipeline.

**Do not use:**

- **Gemma 3 270M** — 170M of its params are embeddings, zero-shot collapsed to code fences, and
  the Gemma Terms are custom/gated. Only worth a SFT bake-off if you specifically need its 32K
  context or multilingual behavior.
- **Qwen3-0.6B** — actually 752M params and 570 MB q4f16; works on v4 but is not tiny, and it
  emits reasoning tokens.
- **Flan-T5-small / T5-small** — 91–100 MB and Apache 2.0, but seq2seq measured 12.6 s / 40
  tokens and produced nothing; 512-token practical input is a poor fit for tool traces.
- **DistilBART-CNN-6-6** — 310 MB q4f16, 1K context, news-summary prior; wrong shape and size.
- **TinyLlama** — 1.1B, ~600 MB q4, not in the tiny class.
- **Moonshine** — speech-to-text (27M/61M); wrong modality, not a summarizer.

## Measured vs assumed

**Measured here:** ONNX file sizes from the Hugging Face API; WebGPU load and generation times;
the WASM q4f16 failure; v3 vs v4 failures; SmolLM2 export success and Granite export failure with
Optimum 2.1.0; existing PEFT adapters for SmolLM2-360M and Granite; dataset licenses from the HF
API; the collector's turn shape from the source.

**Assumed / unverified:** that SFT will make 135M or 360M good at this task; that MLX LoRA works
on `lfm2` and `granitemoehybrid` (architecture code exists, no run here); that Gemma 3 270M
exports cleanly with Optimum (config present, not run); vendor benchmark claims; dataset quality
beyond the samples inspected. The zero-shot outputs are single samples and should not be used to
rank models.

**Biggest risk:** training a model whose architecture cannot be re-exported to a browser ONNX
without custom work. Resolve that before the next training run.

## Links

Models: [SmolLM2-360M](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct) ·
[SmolLM2-135M](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) ·
[Granite 4.0 350M](https://huggingface.co/ibm-granite/granite-4.0-350m) ·
[LFM2.5-350M](https://huggingface.co/LiquidAI/LFM2.5-350M) ·
[Gemma 3 270M](https://huggingface.co/google/gemma-3-270m-it) ·
[Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B)

ONNX: [SmolLM2-360M](https://huggingface.co/onnx-community/SmolLM2-360M-Instruct-ONNX) ·
[SmolLM2-135M](https://huggingface.co/onnx-community/SmolLM2-135M-Instruct-ONNX) ·
[Granite](https://huggingface.co/onnx-community/granite-4.0-350m-ONNX-web) ·
[LFM2.5](https://huggingface.co/onnx-community/LFM2.5-350M-ONNX) ·
[Gemma 3](https://huggingface.co/onnx-community/gemma-3-270m-it-ONNX)

Tooling: [Transformers.js](https://github.com/huggingface/transformers.js) ·
[Transformers.js dtypes](https://huggingface.co/docs/transformers.js/guides/dtypes) ·
[Optimum ONNX export](https://huggingface.co/docs/optimum-onnx/onnx/usage_guides/export_a_model) ·
[onnx-community convert-to-onnx](https://huggingface.co/spaces/onnx-community/convert-to-onnx) ·
[Liquid ONNX export](https://github.com/Liquid4All/onnx-export) ·
[MLX-LM](https://github.com/ml-explore/mlx-lm)

Prior work: [`tiny-writer.md`](./tiny-writer.md) · [`README.md`](./README.md) ·
[`browser-test/measure.html`](./browser-test/measure.html)
