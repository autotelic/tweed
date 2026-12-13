#!/usr/bin/env python3
"""Fine-tune Granite 4.0 350M on the Anomaly tweet pairs with LoRA on MPS."""

from __future__ import annotations

import json
import os
import random
import time
from pathlib import Path

import torch
from peft import LoraConfig, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer

ROOT = Path(__file__).resolve().parent
PAIRS = ROOT / "corpus" / "spark-pairs.jsonl"
OUT = ROOT / "model-smol-sparks"
BASE = "HuggingFaceTB/SmolLM2-360M-Instruct"

SYSTEM = (
    "You write posts for a fake timeline where coding agents narrate their work. "
    "The voice is the OpenCode/Anomaly team on X: lowercase, dry, specific, a little unhinged, "
    "never marketing. Keep the specific detail and the joke. One post, under 220 characters. "
    "No hashtags, no emoji, no explanation."
)

def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    random.seed(7)
    torch.manual_seed(7)

    pairs = [json.loads(line) for line in PAIRS.read_text().splitlines() if line.strip()]
    print("pairs", len(pairs), flush=True)

    tokenizer = AutoTokenizer.from_pretrained(BASE)
    model = AutoModelForCausalLM.from_pretrained(
        BASE,
        dtype=torch.float32,
        low_cpu_mem_usage=True,
    )
    model.config.use_cache = False

    lora = LoraConfig(
        r=16,
        lora_alpha=32,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules="all-linear",
    )
    model = get_peft_model(model, lora)
    model.to("mps")
    model.train()
    model.print_trainable_parameters()

    optimizer = torch.optim.AdamW(
        [p for p in model.parameters() if p.requires_grad],
        lr=1e-3,
        weight_decay=0.01,
    )

    def encode(gist: str, tweet: str) -> tuple[list[int], list[int]]:
        prompt = tokenizer.apply_chat_template(
            [
                {"role": "system", "content": SYSTEM},
                {"role": "user", "content": gist},
            ],
            tokenize=False,
            add_generation_prompt=True,
        )
        prompt_ids = tokenizer(prompt, add_special_tokens=False).input_ids
        answer_ids = tokenizer(
            " " + tweet + tokenizer.eos_token, add_special_tokens=False
        ).input_ids
        input_ids = (prompt_ids + answer_ids)[:512]
        labels = ([-100] * len(prompt_ids) + answer_ids)[:512]
        return input_ids, labels

    epochs = 3
    accumulation = 4
    step = 0
    started = time.time()
    for epoch in range(1, epochs + 1):
        order = list(range(len(pairs)))
        random.shuffle(order)
        total = 0.0
        count = 0
        for index in order:
            pair = pairs[index]
            input_ids, labels = encode(pair["spark"], pair["tweet"])
            x = torch.tensor([input_ids], device="mps")
            y = torch.tensor([labels], device="mps")
            out = model(input_ids=x, labels=y)
            loss = out.loss / accumulation
            loss.backward()
            total += out.loss.item()
            count += 1
            step += 1
            if step % accumulation == 0:
                torch.nn.utils.clip_grad_norm_(
                    [p for p in model.parameters() if p.requires_grad], 1.0
                )
                optimizer.step()
                optimizer.zero_grad()
                if (step // accumulation) % 5 == 0:
                    print(
                        f"epoch {epoch} step {step} loss {total / count:.4f} "
                        f"{time.time() - started:.0f}s",
                        flush=True,
                    )
                    total = 0.0
                    count = 0
        print(f"epoch {epoch} done {time.time() - started:.0f}s", flush=True)

    model.eval()
    for gist in [
        "agent deleted a branch that existed for exactly one case",
        "factory daemon was dead for 16 hours and the lock pid was stale",
        "429 tests green, merge still blocked on review",
    ]:
        prompt = tokenizer.apply_chat_template(
            [
                {"role": "system", "content": SYSTEM},
                {"role": "user", "content": gist},
            ],
            tokenize=False,
            add_generation_prompt=True,
        )
        ids = tokenizer(prompt, return_tensors="pt").to("mps")
        with torch.no_grad():
            output = model.generate(
                **ids,
                max_new_tokens=80,
                do_sample=True,
                temperature=0.85,
                top_p=0.95,
                pad_token_id=tokenizer.eos_token_id,
            )
        text = tokenizer.decode(output[0][ids["input_ids"].shape[1] :], skip_special_tokens=True)
        print("SAMPLE", gist, "->", text.strip(), flush=True)

    model.save_pretrained(str(OUT / "adapter"))
    merged = model.merge_and_unload()
    merged.to("cpu")
    merged.save_pretrained(str(OUT / "merged"))
    tokenizer.save_pretrained(str(OUT / "merged"))
    print("saved", OUT / "merged", flush=True)


if __name__ == "__main__":
    main()
