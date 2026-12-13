/**
 * CLI entry for the handoff runtime. Reads sessions JSON, runs the executor,
 * writes results JSON. Dependency-free (bun builtins only).
 *
 *   bun run src/cli.ts --in eval/sessions.jsonl --out eval/out.json --pack packs/voice-pack.json
 */
import { readFileSync, writeFileSync } from "node:fs"
import type { SessionInput } from "./types.ts"
import { write, isRealSession } from "./writer.ts"

function arg(name: string, fallback = ""): string {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] ?? fallback : fallback
}

function load(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"))
}

function loadSessions(path: string): SessionInput[] {
  const raw = readFileSync(path, "utf8")
  const lines = raw.split("\n").filter((l) => l.trim())
  if (lines.length === 0 && raw.trim().startsWith("[")) return JSON.parse(raw) as SessionInput[]
  return lines.map((l) => JSON.parse(l) as SessionInput)
}

const pack = load(arg("pack", "packs/voice-pack.json"))
const sessions = loadSessions(arg("in", "eval/sessions.jsonl"))
const outPath = arg("out", "eval/out.json")

const results = sessions.map((s) => {
  if (!isRealSession(s)) return { key: s.key, project: s.project, dropped: true, type: "progress", post: "" }
  const r = write(s, pack)
  return {
    key: s.key,
    project: s.project,
    lastTool: s.lastTool,
    type: r.type,
    action: r.action,
    dropped: r.dropped,
    beat: r.beat,
    post: r.post,
    need: r.need,
    thing: r.thing,
    number: r.number,
  }
})

writeFileSync(outPath, JSON.stringify(results, null, 1))
console.log(`wrote ${results.length} results to ${outPath}`)
