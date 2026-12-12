#!/usr/bin/env python3
"""Write tweets with poseljacob's Inkling-2-Mini v5 writer on Tinker.

Input (stdin):  {"prompts": ["8-18 word spark", ...]}
Output (stdout): {"tweets": ["...", ...]}

The checkpoint is the public `unbiased_writer_v5-rest-final` sampler from
https://huggingface.co/poseljacob/Inkling-2-Mini-tweet-v5. Tinker needs
TINKER_API_KEY in the environment.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys

MODEL_PATH = (
    "tinker://480f3ca7-0631-533b-9ae8-adc357c500ed:train:0/"
    "sampler_weights/unbiased_writer_v5-rest-final"
)
BASE_MODEL = "thinkingmachines/Inkling-2-Mini"
RENDERER = "tml_v0"

WRITER_V5_SYSTEM = (
    "Turn a short rough spark into a tweet that sounds completely like a real person typing on X. "
    "Keep it sharp, direct, and natural — never like a marketer, AI assistant, or LinkedIn post. "
    "Stay faithful to the actual point and facts in the spark without inventing numbers, models, URLs, or @handles. "
    "Hard rules: no 'not X, it's Y' antithesis, no 'The #1 reason...', 'What if you...', 'Why? Because...', "
    "'Here's how...', 'Fix:', em-dashes, or hashtags. Output only the tweet."
)


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model-path", default=MODEL_PATH)
    parser.add_argument("--temperature", type=float, default=0.72)
    parser.add_argument("--max-tokens", type=int, default=240)
    args = parser.parse_args()

    try:
        payload = json.load(sys.stdin)
        prompts = [str(p) for p in payload.get("prompts", [])]
    except Exception as exc:  # noqa: BLE001
        print(json.dumps({"error": f"bad input: {exc}"}))
        return 2

    if not prompts:
        print(json.dumps({"tweets": []}))
        return 0

    if not os.environ.get("TINKER_API_KEY"):
        print(json.dumps({"error": "TINKER_API_KEY is not set"}))
        return 3

    import tinker
    from tinker import types
    from tinker_cookbook import renderers
    from tinker_cookbook.tokenizer_utils import get_tokenizer

    tokenizer = get_tokenizer(BASE_MODEL)
    renderer = renderers.get_renderer(RENDERER, tokenizer, model_name=BASE_MODEL)
    service = tinker.ServiceClient()
    sampler = await service.create_sampling_client_async(model_path=args.model_path)

    tweets: list[str] = []
    errors: list[str] = []
    for index, prompt in enumerate(prompts):
        try:
            messages = [
                {"role": "system", "content": WRITER_V5_SYSTEM},
                {"role": "user", "content": prompt},
            ]
            model_input = renderer.build_generation_prompt(messages, effort=0.0)
            response = await sampler.sample_async(
                model_input,
                num_samples=1,
                sampling_params=types.SamplingParams(
                    max_tokens=args.max_tokens,
                    temperature=args.temperature,
                    stop=renderer.get_stop_sequences(),
                ),
            )
            parsed, _ = renderer.parse_response(response.sequences[0].tokens)
            content = renderers.get_text_content(parsed).strip()
            tweets.append(content)
            print(f"[inkling] {index + 1}/{len(prompts)} ok", file=sys.stderr)
        except Exception as exc:  # noqa: BLE001
            tweets.append("")
            errors.append(f"{index}: {exc}")
            print(f"[inkling] {index + 1}/{len(prompts)} failed: {exc}", file=sys.stderr)

    print(json.dumps({"tweets": tweets, "errors": errors}))
    return 0 if not errors else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
