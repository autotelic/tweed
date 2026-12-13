#!/usr/bin/env python3
"""Run the current SmolLM2-360M LoRA baseline on the same 20 sessions.

Loads the merged LoRA checkpoint (the same weights as the shipped q8 ONNX) at
fp16 on MPS and feeds each session's last turns with the extractive
"find the detail, write the post" prompt — an apples-to-apples comparison
against the handoff runtime on identical input.

Timing note: the actual shipped artifact is the q8 ONNX in the browser (WASM,
measured 1.9-4.8 s/post in tiny-writer.md). The q8 ONNX on onnxruntime-CPU here
measured ~7-36 s/session (full-sequence greedy); this fp16/MPS run is used for
the *outputs* only.
"""
import json
import time
from pathlib import Path

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

ROOT = Path(__file__).resolve().parents[2]
VP = Path(__file__).resolve().parent
MERGED = ROOT / "model-smol-sparks" / "merged"

SYSTEM_TURNS = (
    "You write one post for a fake timeline read by people who build coding agents. The voice is "
    "the OpenCode/Anomaly team on X: lowercase, dry, specific, a little unhinged, never marketing.\n\n"
    "Find the single most specific, strange, or damning TRUE detail in the last turns. Keep its exact "
    "nouns, numbers, and names. Do not invent anything. Do not summarize the whole session. Delete "
    "hedges and filler. One or two sentences, under 200 characters. No code, SQL, file paths, commands, "
    "URLs, raw error text, hashtags, emoji, or explanation. Reply with the post only."
)


def main():
    tok = AutoTokenizer.from_pretrained(str(MERGED))
    model = AutoModelForCausalLM.from_pretrained(
        str(MERGED), torch_dtype=torch.float16, low_cpu_mem_usage=True
    ).to("mps")
    model.eval()

    sessions = [json.loads(l) for l in open(VP / "sessions.jsonl") if l.strip()]
    out = []
    for s in sessions:
        turns = "\n".join(f"{t['role']}: {t['text']}" for t in (s.get("recent") or []))
        msgs = [
            {"role": "system", "content": SYSTEM_TURNS},
            {"role": "user", "content": f"Last turns:\n{turns}\n\nWrite the post."},
        ]
        prompt = tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)
        ids = tok(prompt, return_tensors="pt").to("mps")
        t0 = time.time()
        with torch.no_grad():
            gen = model.generate(
                **ids, max_new_tokens=48, do_sample=False, pad_token_id=tok.eos_token_id,
            )
        gen_ms = (time.time() - t0) * 1000
        text = tok.decode(gen[0][ids["input_ids"].shape[1]:], skip_special_tokens=True).strip().split("\n\n")[0]
        out.append({"key": s["key"], "project": s["project"], "text": text[:220], "gen_ms": round(gen_ms, 1)})
        print(f"{s['project'][:14]:14} {gen_ms:6.0f}ms  {text[:70]}", flush=True)

    Path(VP / "baseline.json").write_text(json.dumps(out, indent=1))
    print(f"\nwrote {VP/'baseline.json'} ({len(out)} sessions)")


if __name__ == "__main__":
    main()
