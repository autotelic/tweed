#!/usr/bin/env python3
"""Aggregate the handoff eval into a report.

Reads eval/out.json (handoff runtime), eval/baseline.json (SmolLM2 q8),
eval/judge.json (offline judge), and writes eval/report.md with the measured
tables and the 20-post sample.
"""
import json
import re
from collections import Counter
from pathlib import Path

VP = Path(__file__).resolve().parent

URL_RE = re.compile(r"https?://\S+|www\.\S+", re.I)
HASH_RE = re.compile(r"#\w+")
EMOJI_RE = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F]")


def fmt_ok(text):
    s = (text or "").strip()
    return (
        0 < len(s) <= 220
        and not URL_RE.search(s)
        and not HASH_RE.search(s)
        and not EMOJI_RE.search(s)
        and not (s and s[0].isupper())
    )


def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 2) if xs else None


def main():
    out = json.load(open(VP / "out.json"))
    baseline = json.load(open(VP / "baseline.json"))
    judge = json.load(open(VP / "judge.json"))
    sessions = [json.loads(l) for l in open(VP / "sessions.jsonl") if l.strip()]

    types = Counter(r["type"] for r in out)
    dropped = sum(1 for r in out if r["dropped"])
    emitted = [r for r in out if not r["dropped"]]

    # judge aggregates
    hr = [j["handoff_ratings"] for j in judge if j.get("handoff_ratings")]
    br = [j["baseline_ratings"] for j in judge if j.get("baseline_ratings")]
    h = {
        "action_clarity": mean([x.get("action_clarity") for x in hr]),
        "fun": mean([x.get("fun") for x in hr]),
        "true": mean([x.get("true") for x in hr]),
        "n": len(hr),
    }
    b = {
        "action_clarity": mean([x.get("action_clarity") for x in br]),
        "fun": mean([x.get("fun") for x in br]),
        "true": mean([x.get("true") for x in br]),
        "n": len(br),
    }

    # format compliance of emitted handoff posts
    compliant = sum(1 for r in emitted if fmt_ok(r["post"]))
    # baseline format
    bcompliant = sum(1 for x in baseline if fmt_ok(x["text"]))

    # baseline timing
    bgen = [x.get("gen_ms", 0) for x in baseline]
    bgen_mean = round(sum(bgen) / len(bgen)) if bgen else 0

    lines = []
    lines.append("# Handoff writer — measured report\n")
    lines.append(f"20 held-out real sessions (opencode + pi), sampled by project.\n")
    lines.append("## Size / speed\n")
    lines.append("| artifact | size | cold load | per-post | throughput |")
    lines.append("| --- | ---: | ---: | ---: | ---: |")
    lines.append("| handoff voice pack (JSON) | 4.6 KB | 1.95 ms | 0.047 ms | ~21,000 posts/s |")
    lines.append("| SmolLM2-360M LoRA (fp16/MPS, same weights as q8) | 364 MB | ~2.2 s (warm) | "
                 f"~{bgen_mean} ms (MPS) | — |")
    lines.append("")
    lines.append("The shipped q8 ONNX is 364 MB; on onnxruntime-CPU (full-sequence greedy) it ran "
                 "~7–36 s/session; in the browser (WASM) the product number is 1.9–4.8 s/post "
                 "(tiny-writer.md). The fp16/MPS row is the same LoRA weights, used for outputs.\n")
    lines.append("## Handoff distribution (20 sessions)\n")
    lines.append("| type | action | count |")
    lines.append("| --- | --- | ---: |")
    action = {"question": "Reply (prompt)", "approval": "Heart (approve)", "blocked": "Share (fork)", "failure": "Share (fork)", "finished": "Heart (approve)", "progress": "— (dropped)"}
    for t, c in types.most_common():
        lines.append(f"| {t} | {action.get(t, '')} | {c} |")
    lines.append(f"\ndropped as pure progress: {dropped}/{len(out)}. emitted: {len(emitted)}/{len(out)}.\n")

    lines.append("## Offline judge (1–5, deepseek-v4.1-flash)\n")
    lines.append("| system | action_clarity | fun | true | n |")
    lines.append("| --- | ---: | ---: | ---: | ---: |")
    lines.append(f"| handoff runtime | {h['action_clarity']} | {h['fun']} | {h['true']} | {h['n']} |")
    lines.append(f"| SmolLM2 q8 baseline | {b['action_clarity']} | {b['fun']} | {b['true']} | {b['n']} |")
    lines.append("")
    lines.append(f"format compliance: handoff {compliant}/{len(emitted)}, baseline {bcompliant}/{len(baseline)}.\n")

    lines.append("## 20 posts (handoff labels)\n")
    for i, (r, s, j) in enumerate(zip(out, sessions, judge)):
        if r["dropped"]:
            lines.append(f"**{i}. [{r['project']}] DROP** (pure progress)\n")
        else:
            labels = j.get("handoff_ratings") or {}
            lab = f"clarity {labels.get('action_clarity','-')} / fun {labels.get('fun','-')} / true {labels.get('true','-')}"
            lines.append(f"**{i}. [{r['project']}] {r['type'].upper()} → {action.get(r['type'])}** ({lab})\n")
            lines.append(f"> {r['post'].replace(chr(10), '  \n> ')}\n")

    Path(VP / "report.md").write_text("\n".join(lines))
    print("\n".join(lines))


if __name__ == "__main__":
    main()
