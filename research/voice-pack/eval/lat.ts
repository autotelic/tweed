import { readFileSync } from "node:fs"
import { write, isRealSession } from "../src/writer.ts"
const t0 = performance.now()
const pack = JSON.parse(readFileSync("packs/voice-pack.json", "utf8"))
const loadMs = performance.now() - t0
const sessions = readFileSync("eval/sessions.jsonl", "utf8").split("\n").filter(l=>l.trim()).map(l=>JSON.parse(l))
const N = 200
const t1 = performance.now()
for (let i=0;i<N;i++) for (const s of sessions) if (isRealSession(s)) write(s, pack)
const perPostMs = (performance.now() - t1) / (N * sessions.length)
console.log(JSON.stringify({ loadMs: +loadMs.toFixed(2), perPostMs: +perPostMs.toFixed(4), postsPerSec: Math.round(1000/perPostMs) }))
