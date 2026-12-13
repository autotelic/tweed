/**
 * Tier 0 — extractive comedy.
 *
 * The funniest post is usually a true, specific, absurd detail already in the
 * last turns, stated flat. We don't invent the joke; we *select* the beat and
 * lightly frame it (lowercase, drop hedges, optional deadpan tag).
 *
 * Beat selection is the linchpin: coding sessions are full of code/log/path
 * noise, so we reject that aggressively and prefer human prose with a concrete
 * noun + contrast/stakes.
 */
import type { Beat, CaseCard, Candidate, SessionInput, VoicePack } from "./types.ts"
import { codeLike, hasContrast, humanLike, isNoise } from "./noise.ts"

const WORD_RE = /[a-z0-9][a-z0-9'\-]*/g
const NUMBER_TOKEN = /(?:\$?\d+(?:[.,]\d+)*(?:%|gb|mb|kb|k|ms|s|h|hrs?|d|days?|x)?)|\d{1,2}:\d{2}/g

export function tokens(text: string): string[] {
  return (text.toLowerCase().match(WORD_RE) ?? [])
}

export function salientTokens(text: string): string[] {
  const out: string[] = []
  for (const m of text.match(NUMBER_TOKEN) ?? []) out.push(m.toLowerCase())
  for (const w of text.match(WORD_RE) ?? []) {
    if (w === w.toLowerCase()) continue
    if (/[A-Z]/.test(w) && (w.charAt(0) === w.charAt(0).toUpperCase() || w.includes("_") || w.includes("."))) out.push(w)
  }
  return out
}

const URL_RE = /https?:\/\/\S+|www\.\S+|\/\/\S+|\b\w[\w.-]*\.(com|dev|ai|io|ly|net|co|org)([/?#]\S*)?/gi
const FENCE_RE = /```[\s\S]*?```/g
const INLINE_PATH_RE = /(?:^|\s)(?:~\/|\.\.?\/|\/)[\w@./-]*(?:\/[\w@./-]+)+/g
const HASH_RE = /\b[0-9a-f]{6,}\b/gi
const HEADING_RE = /^\s{0,4}#{1,6}\s+/gm
const LABEL_RE = /^\s{0,4}[A-Za-z]{2,24}:\s+/m
const HEDGES = [
  /^(so|ok so|okay|ok|right|yeah|well|i mean|honestly|basically|anyway|also|and then|but|and)\s+/i,
  /^(i'm going to|i'll|let me|we need to|we should|i need to|going to|gonna|just|the thing is|it turns out|before you go any further|now)\s+/i,
]
const FILLER_TAIL =
  /\s+(i think|i guess|maybe|probably|kind of|sort of|a bit|or something|or whatever|you know|right now|for now)\s*[.!]?$/i

export function cleanBeat(text: string): string {
  let t = (text ?? "")
    .replace(FENCE_RE, " ")
    .replace(URL_RE, " ")
    .replace(HEADING_RE, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]*)\*\*/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(HASH_RE, " ")
    .replace(INLINE_PATH_RE, " ")
    .replace(/\s+(at|in|from|to|under)\s+$/i, " ")
    .replace(/\s+/g, " ")
    .trim()
  t = t.replace(/^(assistant|user|tool)\s*:\s*/i, "")
  t = t.replace(LABEL_RE, "")
  t = t.replace(/^[—–-]\s*/, "")
  for (const h of HEDGES) t = t.replace(h, "")
  t = t.replace(FILLER_TAIL, ".")
  // drop a trailing "…" or a trailing colon that left an instruction hanging
  t = t.replace(/[…]+$/, "").trim()
  if (/:\s*$/.test(t) && t.length < 60) t = t.replace(/:\s*$/, "").trim()
  const m = t.match(/[A-Za-z]/)
  if (m && m.index !== undefined) {
    const ch = t.charAt(m.index)
    if (ch === ch.toUpperCase()) {
      t = t.slice(0, m.index) + ch.toLowerCase() + t.slice(m.index + 1)
    }
  }
  t = t.replace(/\s+([,.;:])/g, "$1")
  t = t.replace(/\s+—/g, " —")
  t = t.trim()
  if (t.length > 220) {
    const cut = t.slice(0, 220)
    const ws = cut.lastIndexOf(" ")
    t = (ws > 140 ? cut.slice(0, ws) : cut).trim()
  }
  return t
}

const STAKE_NEG = /dead|died|blocked|broken|failed|error|bug|stale|stuck|missing|nothing|none|empty|truncated|conflict|regression|wrong|never|undercount|mismatch|clobbered|garbled|flicker/i
const STAKE_POS = /green|passed|fixed|verified|shipped|merged|working|works|succeeded|clean|healthy|restored|installed|ready/i

export function beatScore(text: string, role: string): { score: number; reasons: string[] } {
  const reasons: string[] = []
  const sal = salientTokens(text)
  let score = 0

  if (codeLike(text)) {
    reasons.push("code")
    score -= 0.6
  }
  if (sal.length > 0) {
    score += Math.min(0.25, 0.08 * sal.length)
    reasons.push("specific")
  }
  if (/\d/.test(text)) score += 0.15
  if (humanLike(text)) {
    score += 0.3
    reasons.push("human")
  }
  if (role === "user") score += 0.15
  if (hasContrast(text)) {
    score += 0.15
    reasons.push("contrast")
  }
  if (STAKE_NEG.test(text)) {
    score += 0.15
    reasons.push("stakes")
  } else if (STAKE_POS.test(text)) score += 0.05
  if (text.length <= 140) score += 0.05

  return { score: Math.max(0, Math.min(1, score)), reasons }
}

export function splitBeats(input: SessionInput): Beat[] {
  const turns = input.recent ?? []
  const beats: Beat[] = []
  for (const turn of turns) {
    if (turn.role === "tool") continue
    const clauses = turn.text
      .split(/(?<=[.!?;])\s+|\n+/)
      .map((c) => cleanBeat(c))
      .filter((c) => c.length >= 12 && c.length <= 400)
      .filter((c) => tokens(c).length >= 3)
      .filter((c) => !isNoise(c))
    for (const text of clauses) {
      const { score, reasons } = beatScore(text, turn.role)
      if (score > 0) beats.push({ text, score, reasons })
    }
  }
  beats.sort((a, b) => b.score - a.score)
  return beats.slice(0, 12)
}

/** Produce 3-5 framings of the top beat: raw, compressed, tagged. */
export function extractiveCandidates(
  input: SessionInput,
  pack: VoicePack,
  card: CaseCard,
): Candidate[] {
  const beats = splitBeats(input)
  const candidates: Candidate[] = []
  const used = new Set<string>()
  const push = (text: string, format: string, source: string) => {
    const t = text.trim()
    if (!t || t.length < 6 || used.has(t.toLowerCase())) return
    used.add(t.toLowerCase())
    candidates.push({ text: t, tier: "extractive", format, score: 0, faithful: true, rejects: [], source })
  }

  // take the top few beats (not just one) so the reranker has choice
  for (const beat of beats.slice(0, 3)) {
    push(beat.text, "launch", "beat:raw")
    const two = beat.text.split(/(?<=[.!?])\s+/)
    if (two.length >= 2) push(two[0]!.trim(), "launch", "beat:compressed")
    for (const tag of pack.tagbank) {
      if (beat.text.toLowerCase().includes(tag.slice(0, 12).toLowerCase())) continue
      push(`${beat.text} ${tag}`, card.surprise ? "self-own" : "launch", "beat:tag")
      if (candidates.filter((c) => c.source === "beat:tag").length >= 3) break
      if (candidates.length >= 6) break
    }
    if (candidates.length >= 8) break
  }
  return candidates
}
