#!/usr/bin/env python3
"""Select real-work sessions for eval + reaction-model training.

Filters out the fake/test sessions audience.md says to reject (blood, bash
command outputs, /private/tmp, token_blood, needle.txt, trivial titles) and
writes a deterministic held-out split:

  eval/sessions.jsonl       20 held-out sessions (the acceptance set)
  eval/train-sessions.jsonl 40 sessions for teacher labeling (reaction model)
"""
import json
import random
import re
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE.parent.parent / "data" / "session-digests.jsonl"

JUNK_TITLE = re.compile(
    r"^(test|testing|hello|hi|hey|yo|new session|untitled|empty|scratch|asdf|foo|bar)\b", re.I
)
JUNK = re.compile(
    r"blood|bash command outputs|/private/tmp|/tmp/|blood-proof|token_blood|needle\.txt|"
    r"sessions-test|room-e2e", re.I
)
STATE_MAP = {"working": "working", "blocked": "blocked", "idle": "idle",
             "static": "unknown", "unknown": "unknown"}


def is_real(r):
    blob = f"{r.get('title','')} {r.get('project','')} {r.get('excerpt','')} {r.get('_first_user','')}"
    if JUNK_TITLE.search(r.get("project", "")) or JUNK.search(blob):
        return False
    recent = r.get("recent") or []
    return any(t.get("role") == "user" for t in recent) and len(recent) >= 2


def to_input(r):
    return {
        "key": r["key"],
        "source": r.get("source", "opencode"),
        "project": r.get("project", "(none)"),
        "state": STATE_MAP.get(r.get("state", "unknown"), "unknown"),
        "lastTool": r.get("lastTool"),
        "excerpt": r.get("excerpt", ""),
        "recent": [{"role": t.get("role", "assistant"), "text": t.get("text", ""),
                    "tool": t.get("tool")} for t in (r.get("recent") or [])],
    }


def main():
    rows = [json.loads(l) for l in open(SRC) if l.strip()]
    real = [to_input(r) for r in rows if is_real(r)]
    random.seed(7)
    # stratify by project so the held-out set isn't all one project
    by_project = defaultdict(list)
    for r in real:
        by_project[r["project"]].append(r)
    # round-robin to pick a diverse 60, then split 40/20 by a stable shuffle
    groups = sorted(by_project.values(), key=lambda g: -len(g))
    picked = []
    depth = 0
    while len(picked) < 60 and any(len(g) > depth for g in groups):
        for g in groups:
            if len(g) > depth and len(picked) < 60:
                picked.append(g[depth])
        depth += 1
    random.shuffle(picked)
    train = picked[:40]
    held = picked[40:60]

    for name, data in [("train-sessions.jsonl", train), ("sessions.jsonl", held)]:
        with open(HERE / name, "w") as f:
            for r in data:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        print(f"wrote {len(data)} -> {name}")

    from collections import Counter
    print("held projects", Counter(r["project"] for r in held).most_common(8))
    print("held tools", Counter(r["lastTool"] for r in held).most_common(8))


if __name__ == "__main__":
    main()
