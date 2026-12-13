#!/usr/bin/env python3
"""Offline judge: rate each post on the three product criteria.

For each session, the judge (the offline teacher) rates the handoff post and the
baseline post on 1-5 for:
  (a) action_clarity — does the reader know what to do next
  (b) fun           — fun to read, in the Anomaly brand register
  (c) true          — reflects the session, no invention

Writes eval/judge.json.
"""
import json
import sys
from pathlib import Path

VP = Path(__file__).resolve().parent
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "data"))
from teacher import run_json  # noqa: E402


def rate(session, handoff_post, baseline_post):
    turns = "\n".join(
        f"{t['role']}: {t['text'][:300]}" for t in (session.get("recent") or [])
    )[:1200]
    entries = []
    if handoff_post:
        entries.append(f"post A (handoff): {handoff_post}")
    if baseline_post:
        entries.append(f"post B (baseline): {baseline_post}")
    if not entries:
        return {}
    block = "\n".join(entries)
    prompt = (
        "You are rating posts for a feed read by people who build coding agents "
        "(Anomaly/OpenCode voice: lowercase, dry, specific). For each post rate 1-5 on:\n"
        "action_clarity: does the reader know what to do next\n"
        "fun: is it fun to read (deadpan, specific, a little unhinged)\n"
        "true: does it reflect the session without inventing\n\n"
        f"Session (last turns):\n{turns}\n\n{block}\n\n"
        'Return strict JSON: {"ratings":[{"action_clarity":N,"fun":N,"true":N},...]} '
        f"({len(entries)} ratings in order)."
    )
    obj = run_json(prompt, retries=2)
    ratings = obj.get("ratings", [])
    return ratings


def main():
    sessions = [json.loads(l) for l in open(VP / "sessions.jsonl") if l.strip()]
    handoffs = json.load(open(VP / "out.json"))
    try:
        baseline = json.load(open(VP / "baseline.json"))
    except FileNotFoundError:
        baseline = []

    results = []
    for s, h in zip(sessions, handoffs):
        b = next((x for x in baseline if x["key"] == s["key"]), None)
        hpost = h["post"] if not h["dropped"] else ""
        bpost = b["text"] if b else ""
        ratings = rate(s, hpost, bpost)
        row = {
            "key": s["key"], "project": s["project"],
            "handoff": hpost, "baseline": bpost,
            "handoff_type": h["type"], "action": h["action"], "dropped": h["dropped"],
            "handoff_ratings": None, "baseline_ratings": None,
        }
        if hpost and bpost and len(ratings) == 2:
            row["handoff_ratings"] = ratings[0]
            row["baseline_ratings"] = ratings[1]
        elif hpost and ratings:
            row["handoff_ratings"] = ratings[0]
        elif bpost and ratings:
            row["baseline_ratings"] = ratings[0]
        results.append(row)
        print(f"{s['project'][:14]:14} handoff={hpost[:40]!r} base={bpost[:40]!r} ratings={ratings}", flush=True)

    Path(VP / "judge.json").write_text(json.dumps(results, indent=1))
    print(f"\nwrote {VP/'judge.json'}")


if __name__ == "__main__":
    main()
