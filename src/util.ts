import { createHash } from "node:crypto"
import { homedir } from "node:os"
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

const TOPIC_NOUNS = [
  "rule",
  "loop",
  "factory",
  "bench",
  "token",
  "schema",
  "split",
  "review",
  "merge",
  "branch",
  "repo",
  "server",
  "daemon",
  "worker",
  "lock",
  "poller",
  "prompt",
  "harness",
  "agent",
  "session",
  "model",
  "cache",
  "table",
  "column",
  "migration",
  "endpoint",
  "preview",
  "link",
  "post",
  "page",
  "site",
  "tui",
  "desktop",
  "mobile",
]

const STOPWORDS = new Set([
  "the", "and", "that", "this", "with", "from", "have", "has", "were", "was", "will",
  "would", "could", "should", "then", "than", "there", "their", "them", "they", "into",
  "over", "under", "about", "after", "before", "because", "while", "which", "what",
  "when", "your", "here", "just", "only", "also", "very", "really", "still", "even",
])

/** The project word from the directory: longest meaningful token. */
const projectWord = (session: SessionSnapshot): string => {
  if (session.directory === homedir()) return ""
  const base = (session.directory ?? "").split("/").filter((part) => part.length > 0).pop() ?? ""
  const tokens = base
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2 && !/^\d+$/.test(token) && token !== "worktrees" && token !== "herdr")
  if (tokens.length === 0) return ""
  return tokens.reduce((best, token) => (token.length > best.length ? token : best), tokens[0]!)
}

/** The session's topic noun: first topic word in the title/recent text, else the longest content word. */
const topicWord = (session: SessionSnapshot): string => {
  const text = [
    session.title,
    session.lastText,
    ...(session.recent ?? []).filter((turn) => turn.role !== "tool").map((turn) => turn.text),
  ]
    .join(" ")
    .toLowerCase()
  for (const noun of TOPIC_NOUNS) {
    if (new RegExp(`\\b${noun}\\b`).test(text)) return noun
  }
  const words = (text.match(/[a-z][a-z'-]{4,}/g) ?? []).filter((word) => !STOPWORDS.has(word))
  return words[0] ?? ""
}

/**
 * Display name is about the session (project + topic); the handle stays the
 * stable hashed adjective_noun so identity survives across turns.
 */
export const authorFor = (session: SessionSnapshot): Author => {
  const digest = hash(session.key)
  const adjective = ADJECTIVES[parseInt(digest.slice(0, 2), 16) % ADJECTIVES.length]!
  const noun = NOUNS[parseInt(digest.slice(2, 4), 16) % NOUNS.length]!
  const project = projectWord(session)
  const topic = topicWord(session)
  const named =
    project.length > 0 && topic.length > 0 && topic !== project
      ? `${titleCase(project)} ${titleCase(topic)}`
      : project.length > 0
        ? `${titleCase(project)} ${titleCase(noun)}`
        : `${titleCase(adjective)} ${titleCase(noun)}`
  return {
    name: named,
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
