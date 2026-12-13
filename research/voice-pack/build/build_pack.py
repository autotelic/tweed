#!/usr/bin/env python3
"""Compile the handoff voice pack (offline).

The product is a handoff card: you context-switch to X while an agent runs and
the feed shows you *what your agents need* as native-feeling posts. The post
implies the action — Reply (prompt), Repost (continue), Heart (approve),
Share (fork).

The pack is tiny: lexicons for the deterministic beat extractor, and the
action-implying tag lines per handoff type. No frames, no reaction model.
"""
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "packs" / "voice-pack.json"

LEXICONS = {
    "tools": [
        "bash", "grep", "read", "edit", "write", "git", "gh", "github", "npm", "pnpm",
        "node", "docker", "redis", "postgres", "claude", "chrome", "datadog", "opensearch",
        "sentry", "vercel", "slack", "webpack", "vite", "eslint", "prettier", "typescript",
        "rust", "python", "sqlite", "gdb", "llm", "api", "cli", "daemon", "validator",
        "linter", "compiler", "deploy", "branch", "merge", "repo", "test", "tests",
        "fixture", "log", "logs", "metric", "metrics", "event", "signal", "signals",
        "query", "cache", "prompt", "context", "model", "token", "tokens", "worker",
        "job", "pipeline", "migration", "schema", "endpoint", "request", "response",
        "server", "client", "agent", "session", "opencode", "pi", "factory", "daemon",
    ],
    "actions": [
        "deleted", "remove", "removed", "fixed", "fixing", "merged", "built", "building",
        "shipped", "broke", "broken", "dead", "died", "blocked", "unblocked", "wrote",
        "rewrote", "refactored", "collapsed", "combined", "fused", "expanded", "traced",
        "debugged", "added", "split", "released", "upgraded", "downgraded", "renamed",
        "reverted", "restored", "cleaned", "reinstalled", "unloaded", "reloaded",
        "published", "generated", "clobbered", "shadowing", "undercount", "truncated",
        "renaming", "swapping", "switched", "replaced", "installed", "pulled", "pushed",
    ],
    "nouns": [
        "blood", "factory", "factories", "repo", "branch", "token", "prompt", "agent",
        "agents", "model", "models", "tui", "desktop", "mobile", "bench", "build",
        "patch", "lock", "pid", "daemon", "subagent", "skill", "harness", "line",
        "intern", "interns", "vocoder", "font", "jingle", "test", "tests", "deploy",
        "merge", "review", "filter", "query", "validator", "linter", "poller", "worker",
        "symlink", "shim", "wrapper", "conflict", "regression", "fixture", "server",
        "domain", "account", "accounts", "component", "theme", "logo", "layout", "pr",
    ],
    "outcome_neg": [
        "dead", "died", "blocked", "broken", "failed", "failure", "error", "bug", "stale",
        "stuck", "missing", "nothing", "none", "empty", "truncated", "conflict",
        "regression", "slow", "noise", "noisy", "wrong", "never", "undercount",
        "mismatch", "ambiguous", "unnoticed", "noticed", "clobbered", "garbled",
    ],
    "outcome_pos": [
        "green", "passed", "passes", "fixed", "verified", "shipped", "merged", "working",
        "works", "succeeded", "success", "quiet", "quieter", "clean", "clear", "healthy",
        "restored", "reinstalled", "released", "installed", "ready",
    ],
    "surprise": [
        "nobody noticed", "no regrets", "of course", "obviously", "never", "honestly",
        "turns out", "for exactly", "a miracle", "what the", "can't deal", "nooooo",
        "of course both", "that's not normal", "insane", "crazy", "i don't see",
        "did we lose", "worth it",
    ],
    "adjectives": [
        "small", "tiny", "boring", "stupid", "haunted", "little", "minor", "weird",
        "slow", "ugly", "quiet", "fake", "broken", "stale", "single-use",
    ],
}

# Action-implying tag lines per handoff type. The post is [beat] + [tag].
# The tag makes the needed interaction obvious without a literal "click approve".
HANDOFF = {
    "question": {"action": "reply", "tags": ["", "which way?", "answer me and i go"]},
    "approval": {"action": "heart", "tags": ["approve?", "go?", "thumbs up and i go"]},
    "blocked": {"action": "share", "tags": ["somebody unblock this", "fork this over", "this one needs a human"]},
    "failure": {"action": "share", "tags": ["handing this off", "not me", "forking this over"]},
    "finished": {"action": "heart", "tags": ["good to go", "that's a wrap", "shipped"]},
}

pack = {
    "version": 3,
    "lexicons": LEXICONS,
    "handoff": HANDOFF,
    "lore": [
        "opencode", "hex", "tear", "openmono", "opentui", "blood", "bdu", "bfd",
        "bgrep", "bjq", "astra", "dax", "kit", "jay", "intern", "interns",
        "factory", "lockheed", "psychoscript", "cursor", "should have used hex",
    ],
}

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(pack, ensure_ascii=False, indent=1))
print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")
