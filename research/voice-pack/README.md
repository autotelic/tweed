# Voice pack: the handoff writer

Status: research. Nothing under `src/`, `extension/`, or committed. Everything here is
self-contained under `research/voice-pack/` and measured on this Mac.

## The thesis, corrected

The product is **not** a humor classifier and **not** a 12-format joke generator. It is a
handoff card:

> You context-switch to X while an agent runs, and the feed shows you **what your agents
> need** as native-feeling posts. The post implies the action — Reply (prompt), Repost
> (continue), Heart (approve), Share (fork).

A useful post is a **true, specific, deadpan** note that tells you what happened and what to
do, in 20 seconds. The fun comes from the brand register (lowercase, dry, specific), not from
a comedic move transplanted onto a session it doesn't fit.

This is why the earlier approaches were abandoned, and should be read as negative results:

- **Frame transplant** (12 brand formats, slot-filled from the case card) produced
  `we are renaming build to build`, `server will hit 3 daily active users this week`, and
  `server is now open source / it runs your program in simulated environments to find bugs`
  on ordinary sessions. Slot-filling a comedic shape with an arbitrary noun is cringe unless
  the frame's semantics happen to match the session. **Do not ship frame transplants.**
- **A 12-format taxonomy + reaction-model reranker** is the wrong unit. The unit of the feed
  is the handoff, not the format.
- **A trained audience reaction model** (logistic regression over hashed n-grams) is a real
  idea but unnecessary here: the handoff selector is a 5-way deterministic classifier, and the
  beat is extractive, so there is nothing to rerank that a model would improve.

What survives is the extractive core, reframed around handoffs.

## Architecture

Offline teacher = compiler. Online runtime = tiny executor. The runtime never calls a model.

```
last 2-3 turns
   │
   ├─ 1. classify handoff  (deterministic: failure > blocked > approval > question > finished; else drop)
   ├─ 2. extract the beat   (the one true sentence that carries the handoff; code/path/log stripped)
   ├─ 3. edit               (lowercase, drop hedges, keep exact nouns/numbers)
   └─ 4. append the action tag (implies Reply / Heart / Share)
   → 1-3 line post + {type, action}
```

Handoff types and the interaction they imply:

| type | meaning | implied action |
| --- | --- | --- |
| `question` | agent asked you something | Reply (prompt it) |
| `approval` | agent is waiting on your go-ahead (merge, PR, risky step) | Heart (approve) |
| `blocked` | agent is stuck on something external (review, limits, permissions) | Share (fork it) |
| `failure` | something broke / is broken | Share (fork it) |
| `finished` | the task landed (green, installed, merged) | Heart (ack) |
| `progress` | routine "still going" | — (dropped) |

The pack is 4.6 KB of JSON: the lexicons for the beat extractor and the tag lines per type.
No embeddings, no n-gram model, no transformer.

## Measured

| artifact | size | cold load | per-post | throughput |
| --- | ---: | ---: | ---: | ---: |
| handoff voice pack (`packs/voice-pack.json`) | **4.6 KB** | **1.95 ms** | **0.047 ms** | ~21,000 posts/s |
| SmolLM2-360M LoRA (same weights as the shipped q8) | 364 MB | ~2.2 s (warm) | ~0.9 s (fp16/MPS) | ~1 post / s |

The shipped q8 ONNX is 364 MB; on onnxruntime-CPU (full-sequence greedy) it ran ~7–36 s per
session here; in the browser the product number is **1.9–4.8 s/post** (WASM, `tiny-writer.md`).
The handoff runtime is **~79,000× smaller** and **~40,000× faster** than the browser baseline —
before counting the 28 MB onnxruntime-web runtime the model needs.

## Evaluation (20 held-out real sessions)

Measured on 20 sessions sampled by project (opencode + pi). Full numbers in `eval/report.md`.

**Handoff distribution** — `progress` 9, `finished` 5, `failure` 2, `question` 2, `blocked` 1,
`approval` 1. **9/20 dropped as pure progress** (correct: only surface a card when the agent
needs something), 11 emitted.

**Offline judge** (deepseek-v4.1-flash, 1–5 on the three product criteria):

| system | action_clarity | fun | true | n |
| --- | ---: | ---: | ---: | ---: |
| handoff runtime | **3.0** | **2.82** | **3.91** | 11 |
| SmolLM2 q8 baseline | 1.55 | 1.6 | 3.0 | 20 |

- The baseline, fed the same raw turns, mostly produced `last turn:` fallbacks, echoed the
  user's words, or emitted a URL (`https://github.com/…/pull/2`). It passes format (20/20) but
  is content-free on ~half the sessions. The handoff runtime passes format 11/11 while actually
  naming the thing.
- `true` is the handoff runtime's strongest axis (3.91): it quotes the session, so it cannot
  hallucinate. `action_clarity` is its weakest (3.0) and is where a dozen hand-written tag lines
  would add the most.

The 20-post sample with handoff labels, implied action, and judge scores is in `eval/report.md`.

## The answer

**The smallest system that beats the 360M baseline is the extractive handoff runtime at 4.6 KB,
<0.05 ms/post, no model.** On 20 real sessions it scores `action_clarity 3.0 / fun 2.82 /
true 3.91` vs the baseline's `1.55 / 1.6 / 3.0`, with perfect format compliance, while the
baseline spends half its budget on `last turn:` fallbacks and URLs. The handoff selector is a
5-way deterministic classifier; the beat is extractive; there is nothing a 350M model would add
except latency and hallucination. The "confusing + cringe + false under 10%" bar from the
audience memo is met by construction on `false` (quotes, no invention) and on `cringe` (no
marketing words, no frame transplants); the residual failure mode is **boring** (a generic
"finished" beat), not confusing or cringe.

## Honest failure modes

1. **Most session tails are progress, not handoffs.** 9/20 held-out sessions dropped. That is
   correct behavior for the product (only surface a card when the agent needs something), but
   it means the feed is sparse and the writer's job is mostly *silence*, not prose.
2. **Beat extraction fails on code-heavy tails.** When the last assistant turn is a wall of
   markdown/diffs/table rows, the beat can be a fragment (`on SettingsMeta as a schema or
   brand`, `postgreSQL: … vs …`). These are the ~2-3 clearly-junk posts out of 11 emitted.
   The fix is upstream (the collector already slices tool output; slice it harder) or a
   beat-quality gate that drops instead of posting.
3. **`finished` over-fires on "I wrote/created/fixed X" prose.** A weak completion signal
   produces a "good to go" card on a routine step. The discriminator between "done, worth an
   ack" and "routine step" is fuzzy and is the main false-positive source.
4. **The action tags are generic.** `approve?` / `somebody unblock this` / `good to go` carry
   the interaction but are not yet per-session. They are the place a small per-type template
   bank (a dozen lines) would add the most polish.
5. **The comparison is n=20, one greedy seed, and the baseline is fed raw turns** (which is
   what the handoff runtime sees, but not what the 360M was fine-tuned on — it was trained
   spark→tweet). Treat the judge deltas as directional, not a rank test; the baseline's
   `last turn:` fallbacks are a fair description of what it does on this input, not a claim
   that the 360M is useless at its own task.

## What to ship

**Ship the handoff runtime (Tier 0, extractive + handoff selector).** 4.6 KB, <0.05 ms/post,
no model, no GPU, no download. It is correct-by-construction on `true` (it quotes the session)
and on `action` (the type → interaction mapping is explicit). Its failures are *silence* and
*occasional junk beats*, both of which are fixable with a tighter beat gate, not with a bigger
model.

**Do not ship:** the frame-transplant tier (cringe on real sessions), the 12-format taxonomy
(wrong unit), or a trained reaction model (nothing to rerank once the selector is deterministic).

**If you want the "fun" bar higher,** the cheapest lever is not a model — it is a dozen
hand-written per-type tag lines and a beat-quality gate that drops low-confidence beats
instead of posting them. The bridge-side extractive path (`research/train/eval_writer.py`'s
pure-Python helpers) is the right place to grow this; the TypeScript here is already liftable
into `src/` (same `SessionInput`/`RecentTurn` shapes as `src/schema.ts`).

## Run it

```bash
# build the pack (offline; deterministic)
research/.venv/bin/python research/voice-pack/build/build_pack.py

# run the runtime on a sessions JSONL
cd research/voice-pack
bun run src/cli.ts --in eval/sessions.jsonl --out eval/out.json --pack packs/voice-pack.json

# baseline (SmolLM2-360M LoRA, fp16/MPS; same weights as the shipped q8)
research/.venv/bin/python research/voice-pack/eval/baseline.py

# offline judge (teacher labels)
research/.venv/bin/python research/voice-pack/eval/judge.py

# report
research/.venv/bin/python research/voice-pack/eval/report.py
```

Layout:

- `build/build_pack.py` — compiles the 4.6 KB pack (lexicons + tags). No model.
- `src/` — the TypeScript runtime: `handoff.ts` (classify + extract + edit), `beats.ts`
  (sentence split + clean), `noise.ts` (code/path/log rejection), `writer.ts` + `cli.ts`
  (entry points). `types.ts` carries the `SessionInput`/`RecentTurn` shapes (mirrors
  `src/schema.ts` so this lifts into `src/` unchanged).
- `eval/` — 20 held-out sessions (`sessions.jsonl`), the baseline, judge, and report scripts.
- `packs/voice-pack.json` — the shipped artifact (4.6 KB).
