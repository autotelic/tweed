import { createHash } from "node:crypto"
import type { Author, SessionSnapshot } from "./schema.ts"

export const hash = (input: string): string =>
  createHash("sha256").update(input).digest("hex")

export const hueFor = (input: string): number => parseInt(hash(input).slice(0, 6), 16) % 360

const ADJECTIVES = [
  "feral",
  "haunted",
  "sleepy",
  "petty",
  "cosmic",
  "soggy",
  "lawful",
  "cursed",
  "gentle",
  "rogue",
  "damp",
  "blazing",
  "tidy",
  "brave",
  "unhinged",
  "polite",
  "anxious",
  "smug",
  "lucid",
  "nimble",
  "salty",
  "stoic",
]

const NOUNS = [
  "gremlin",
  "custodian",
  "intern",
  "wizard",
  "raccoon",
  "goblin",
  "moth",
  "badger",
  "cryptid",
  "clerk",
  "oracle",
  "menace",
  "pigeon",
  "ferret",
  "swamp",
  "ghost",
  "accountant",
  "gardener",
  "mechanic",
  "archivist",
  "possum",
  "heron",
]

const titleCase = (word: string): string =>
  word.length === 0 ? word : word[0]!.toUpperCase() + word.slice(1)

/** A deliberately unserious persona derived from the session. */
export const authorFor = (session: SessionSnapshot): Author => {
  const digest = hash(session.key)
  const adjective = ADJECTIVES[parseInt(digest.slice(0, 2), 16) % ADJECTIVES.length]!
  const noun = NOUNS[parseInt(digest.slice(2, 4), 16) % NOUNS.length]!
  return {
    name: `${titleCase(adjective)} ${titleCase(noun)}`,
    handle: `@${adjective}_${noun}`,
    hue: hueFor(session.key),
  }
}

export const clamp = (text: string, max: number): string => {
  const clean = text.replace(/\s+/g, " ").trim()
  if (clean.length <= max) return clean
  return clean.slice(0, max - 1).trimEnd() + "…"
}

export const timeAgo = (ts: number, now = Date.now()): string => {
  const seconds = Math.max(0, Math.round((now - ts) / 1000))
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h`
  return `${Math.round(seconds / 86400)}d`
}

export const compactNumber = (n: number | undefined): string => {
  if (n === undefined) return ""
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`
  return `${(n / 1_000_000).toFixed(1)}m`
}
