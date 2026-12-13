import { crc32 } from "node:zlib"

interface Weights {
  feat_dim: number
  char_n: number[]
  word_n: number[]
  W: number[][]
  b: number[]
}

export interface RankContext {
  beats: ReadonlyArray<string>
  label?: string
  project?: string
  title?: string
  context?: string
}

let M: Weights | null = null

export function loadWeights(weights: Weights): void {
  M = weights
}

const WORD_RE = /[A-Za-z0-9]+(?:['\u2019-][A-Za-z0-9]+)*/g

const hash = (value: string): number => (crc32(Buffer.from(value, "utf8")) >>> 0) % (M?.feat_dim ?? 1)

const featText = (text: string, weight: number, feats: Map<number, number>): void => {
  if (M === null) return
  const low = text.toLowerCase()
  for (const n of M.char_n) {
    for (let i = 0; i + n <= low.length; i++) {
      const f = hash(`c${n}:${low.slice(i, i + n)}`)
      feats.set(f, (feats.get(f) ?? 0) + weight)
    }
  }
  const words = low.match(WORD_RE) ?? []
  for (const n of M.word_n) {
    for (let i = 0; i + n <= words.length; i++) {
      const f = hash(`w${n}:${words.slice(i, i + n).join(" ")}`)
      feats.set(f, (feats.get(f) ?? 0) + weight)
    }
  }
}

const score = (context: RankContext, beat: string, pos: number): number => {
  if (M === null) return 0
  const feats = new Map<number, number>()
  featText(`beat: ${beat}`, 1, feats)
  featText(
    `label: ${context.label ?? ""}\nproject: ${context.project ?? ""}\ntitle: ${context.title ?? ""}\ncontext: ${context.context ?? ""}`,
    0.3,
    feats,
  )
  const hashed = (name: string, value: number): void => {
    const f = hash(`h:${name}`)
    feats.set(f, (feats.get(f) ?? 0) + 5 * value)
  }
  hashed(`pos:${pos}`, 1)
  hashed(`wc:${Math.min(beat.split(/\s+/).length, 40) / 5 | 0}`, 1)
  let total = M.b[1]! - M.b[0]!
  for (const [f, v] of feats) {
    const row = M.W[f]
    if (row !== undefined) total += v * (row[1]! - row[0]!)
  }
  return total
}

export function pickBeat(context: RankContext): string | null {
  if (M === null) return null
  let best: string | null = null
  let bestScore = -Infinity
  context.beats.forEach((beat, index) => {
    const value = score(context, beat, index)
    if (value > bestScore) {
      bestScore = value
      best = beat
    }
  })
  return best
}
