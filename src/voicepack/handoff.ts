/**
 * Handoff detection + beat extraction (the product, not a joke generator).
 *
 * The feed shows you what your agents need. The last turns -> a handoff type
 * -> one true beat -> a 1-3 line post in the brand register that implies the
 * interaction: Reply (prompt), Repost (continue), Heart (approve), Share (fork).
 */
import { readFileSync } from "node:fs"
import type { SessionInput } from "./types.ts"
import { cleanBeat } from "./beats.ts"
import { codeLike, isNoise } from "./noise.ts"
import { loadWeights, pickBeat } from "./beat_ranker.ts"

let rankerReady = false
const ensureRanker = (): void => {
  if (rankerReady) return
  rankerReady = true
  try {
    const raw = readFileSync(new URL("./beat_ranker.weights.json", import.meta.url), "utf8")
    loadWeights(JSON.parse(raw) as Parameters<typeof loadWeights>[0])
  } catch {
    // No weights: the heuristic below still works.
  }
}

export type HandoffType = "question" | "approval" | "blocked" | "failure" | "finished" | "progress"
export type Action = "reply" | "repost" | "heart" | "share" | "none"

const SIGNALS: Record<Exclude<HandoffType, "progress">, string[]> = {
  failure: ["failed", "error", "broken", "broke", "dead", "quota exceeded", "not working", "didn't work", "exceeded", "traceback", "uncaught", "fundamentally broken"],
  blocked: ["blocked", "stuck", "can't proceed", "waiting on", "needs review", "on hold", "hitting", "credit limit", "deeper", "keychain", "permission", "limits"],
  approval: ["approve", "ready to", "shall i", "thumbs up", "your call", "pr is open", "waiting for your", "mergeable", "yes/no", "open and verified", "awaiting"],
  question: ["can you", "do you want", "should i", "which one", "what should", "let me know", "what happened with", "you need to", "you should", "you can", "switch it", "use your"],
  finished: ["done", "shipped", "merged", "complete", "green", "installed", "verified", "ready", "pulled", "is implemented", "is now at"],
}

const PRIORITY: Exclude<HandoffType, "progress">[] = ["failure", "blocked", "approval", "question", "finished"]

export function detectHandoffType(text: string): { type: HandoffType; hit: string } {
  const low = text.toLowerCase()
  if (/\?\s*$/.test(text.trim()) || /\?\s/.test(text)) {
    return { type: "question", hit: "?" }
  }
  for (const type of PRIORITY) {
    for (const s of SIGNALS[type]) {
      if (low.includes(s)) return { type, hit: s }
    }
  }
  return { type: "progress", hit: "" }
}

function lastAssistantTurn(input: SessionInput): string {
  const turns = input.recent ?? []
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i]!.role === "assistant") return turns[i]!.text
  }
  return ""
}

/** Split a turn into sentences (the digests use "…" as a separator too). */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?;…])\s+|\n+/)
    .map((s) => cleanBeat(s))
    .filter((s) => {
      if (s.length < 20 || s.length > 400) return false
      if (s.endsWith("…")) return false // truncated by the collector
      if (/\|/.test(s) || /^\s*[-*]/.test(s)) return false // table row / bullet
      if (/\s\(\d+\)\s|\bvs\b.*\d/.test(s)) return false // port/config listing
      if (codeLike(s)) return false // pure code/log
      if (/\b(?:on|in|with|to|of|for|and|is|was|the|a|an|points|shows|gives|takes|needs|uses|says|means|does|goes|gets|makes|has|have)$/i.test(s.replace(/[.;:,]+$/, ""))) return false // cut off
      const letters = (s.match(/[a-z]/gi) ?? []).length
      if (s.length > 12 && letters / s.length < 0.45) return false
      return true
    })
}

function scoreSentence(s: string, hit: string): number {
  let score = 0
  const low = s.toLowerCase()
  if (low.includes(hit) && hit !== "?") score += 3
  if (/\d/.test(s)) score += 1.5
  if (/[A-Z][a-z]|[A-Z]{2,}|_/.test(s)) score += 1
  if (/\b(i|we|you|your|my)\b/i.test(s)) score += 0.5
  if (s.length <= 140) score += 0.5
  if (/:\s*$/.test(s)) score -= 2 // truncated instruction, not a real beat
  const jargon = s.match(/\b(?:architecture|implementation|configuration|environment|resources?|primitives?|isolation|concurrent|workstream|provider|plane|layer|invariant|semantics|abstraction|separation)\b/gi)?.length ?? 0
  score -= 1.5 * jargon
  if (/\b(the|a|an|to|of|for|this|is|are|was)\b/i.test(s) && !/\d/.test(s) && !/[A-Z]/.test(s)) score -= 1 // generic prose
  return score
}

export interface HandoffResult {
  type: HandoffType
  action: Action
  beat: string
  post: string
  need: string
  project: string
  thing: string
  number: string
  dropped: boolean
}

const ACTION_FOR: Record<HandoffType, Action> = {
  question: "reply",
  approval: "heart",
  blocked: "share",
  failure: "share",
  finished: "heart",
  progress: "none",
}

export function writeHandoff(input: SessionInput, pack: any, label?: HandoffType): HandoffResult {
  const text = lastAssistantTurn(input)
  const detected = detectHandoffType(text)
  const type: HandoffType =
    label !== undefined && label !== "progress" ? label : detected.type
  const hit =
    label !== undefined && label !== "progress"
      ? (SIGNALS[type as Exclude<HandoffType, "progress">]?.[0] ?? "")
      : detected.hit
  const project = input.project || "(none)"

  if (type === "progress") {
    return {
      type, action: "none", beat: "", post: "", need: "",
      project, thing: "", number: "", dropped: true,
    }
  }

  // find the sentence that carries the handoff
  const sents = sentences(text)
  let beat = ""
  ensureRanker()
  const ranked = pickBeat({
    beats: sents,
    label: type,
    project,
    title: input.title ?? "",
    context: text,
  })
  if (ranked !== null) beat = ranked
  if (!beat) {
    let pool = hit === "?" ? sents.filter((s) => /\?/.test(s)) : sents.filter((s) => s.toLowerCase().includes(hit))
    if (pool.length === 0) pool = sents
    let best = -1
    for (const s of pool) {
      const sc = scoreSentence(s, hit === "?" ? "?" : hit)
      if (sc > best) {
        best = sc
        beat = s
      }
    }
  }
  if (!beat) beat = sents[0] ?? cleanBeat(text)

  const tags: string[] = pack.handoff[type]?.tags ?? [""]
  const action: Action = ACTION_FOR[type]
  // pick a tag that doesn't duplicate the beat
  let tag = tags[0] ?? ""
  for (const t of tags) {
    if (t && !beat.toLowerCase().includes(t.toLowerCase())) {
      tag = t
      break
    }
  }
  const post = tag ? `${beat}\n\n${tag}` : beat

  // what's needed, stated plainly
  const need: Record<string, string> = {
    question: "an answer",
    approval: "approval",
    blocked: "unblocking",
    failure: "a handoff",
    finished: "an ack",
  }
  // thing + number for the report
  const m = beat.match(/\d+(?:[.,:/-]\d+)*[a-zA-Z%]*/)
  const number = m ? m[0] : ""
  const thing = project

  return {
    type, action, beat, post, need: need[type] ?? "",
    project, thing, number, dropped: false,
  }
}
