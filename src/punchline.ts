import type { TweedConfig } from "./config.ts"
import type { HandoffKind } from "./schema.ts"

export interface PunchlineInput {
  label: HandoffKind
  beat: string
  project: string
  context?: string
}

export interface PunchlineOutput {
  punchline: string
  model: string
}

const BAD =
  /```|`|\*\*|__|^#{1,6}\s|https?:\/\/|(?:~\/|\/Users\/|\/tmp\/|\/private\/)|\b[\w.-]+\.(?:ts|tsx|js|jsx|mjs|json|md|py|rs|go|toml|ya?ml|sql|sh)\b|::|=>|~\/|(?:\s--[a-z])/m
const GENERIC =
  /^(?:review and merge|good to go|handing this off|not me|which way|go|approve|this one needs a human|somebody unblock this)[.!?]*$/i

const clean = (raw: string): string =>
  raw
    .replace(/^["“]|["”]$/g, "")
    .replace(/^\s*(?:punchline|post)\s*:\s*/i, "")
    .replace(/\s+\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim()

/**
 * The punchline may be a metaphor, so it can use words that are not in the
 * beat. It may not introduce a new number or proper noun: those are facts.
 */
export const punchlineIsUsable = (raw: string, beat: string): boolean => {
  const text = clean(raw)
  if (text.length < 8 || text.length > 180) return false
  if (text.split("\n").length > 3) return false
  if (BAD.test(text)) return false
  if (GENERIC.test(text.replace(/[.!?]+$/, ""))) return false
  const source = beat.toLowerCase()
  const sourceDigits = source.replace(/\D/g, "")
  for (const number of text.match(/\d[\w.%]*/g) ?? []) {
    const digits = number.replace(/\D/g, "")
    if (digits.length > 0 && !sourceDigits.includes(digits)) return false
  }
  for (const name of text.match(/\b[A-Z][A-Za-z0-9_-]{2,}\b/g) ?? []) {
    const index = text.indexOf(name)
    const before = text.slice(0, index).trimEnd()
    // A capitalized sentence start is grammar, not a proper noun.
    const sentenceStart =
      index === 0 || /[.!?]\s*$/.test(before) || /\n\s*$/.test(before)
    if (sentenceStart) continue
    const lower = name.toLowerCase()
    if (!source.includes(lower) && !source.includes(lower.replace(/s$/, ""))) return false
  }
  if (beat.length > 20 && text.toLowerCase().includes(beat.toLowerCase().slice(0, 40))) {
    return false
  }
  return true
}

/**
 * The model writes only the second line. The pack has already fixed the true
 * beat, so the model cannot change the fact — only the attitude.
 */
export const generatePunchline = async (
  cfg: TweedConfig,
  input: PunchlineInput,
): Promise<PunchlineOutput | null> => {
  if (cfg.punchlineUrl.length === 0) return null
  try {
    const response = await fetch(`${cfg.punchlineUrl.replace(/\/$/, "")}/punchline`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(cfg.punchlineTimeoutMs),
    })
    if (!response.ok) return null
    const body = (await response.json()) as { punchline?: unknown; model?: unknown }
    if (typeof body.punchline !== "string") return null
    if (!punchlineIsUsable(body.punchline, input.beat)) return null
    return {
      punchline: clean(body.punchline),
      model: typeof body.model === "string" ? body.model : "punchline",
    }
  } catch {
    return null
  }
}
