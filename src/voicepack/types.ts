/**
 * Voice-pack runtime types. These mirror the wire shapes the rest of the repo
 * uses (see src/schema.ts) so the extractor can be lifted into src/ unchanged.
 */

export interface RecentTurn {
  role: "user" | "assistant" | "tool"
  text: string
  tool?: string
}

export interface SessionInput {
  key: string
  source: "pi" | "opencode"
  project: string
  title?: string
  state: "working" | "blocked" | "idle" | "unknown"
  lastTool?: string
  excerpt?: string
  recent?: RecentTurn[]
}

export interface FrameSlot {
  name: string // "thing", "thing2", "adj", ...
  type: string // base type: "thing" | "action" | "place" | "number" | ...
}

export interface Frame {
  id: string
  format: string
  template: string // contains {slot} placeholders, may be multi-line
  slots: FrameSlot[]
  source: string
  lore?: string[]
}

export interface Lexicons {
  tools: string[]
  actions: string[]
  nouns: string[]
  outcome_neg: string[]
  outcome_pos: string[]
  surprise: string[]
  adjectives: string[]
}

export interface VoicePack {
  version: number
  frames: Frame[]
  tagbank: string[]
  lexicons: Lexicons
  lore: string[]
  formats: string[]
}

export interface CaseCard {
  thing: string // concrete noun phrase, lowercase
  action: string // past-tense verb phrase
  place: string // repo / branch / prod / main
  number: string // a count / size / duration (may be "")
  agent: string // the tool / persona that acted
  person: string // a human on the team
  outcome: string // what happened, stated plainly
  outcomeSign: "pos" | "neg" | "neutral"
  surprise: boolean
  salient: string[] // the concrete nouns/numbers to preserve
  loreHits: string[] // brand-lore tokens found in the session
  formats: string[] // candidate formats that fit this fact
}

export interface Beat {
  text: string // raw candidate beat (exact words from the session)
  score: number
  reasons: string[]
}

export interface Candidate {
  text: string
  tier: "extractive" | "frame" | "hybrid"
  format: string
  frameId?: string
  score: number
  faithful: boolean
  rejects: string[]
  source: string
  reactionLabel?: string
  reactionScore?: number
  reactionProbs?: Record<string, number>
}

export interface WriterOutput {
  card: CaseCard
  beats: Beat[]
  candidates: Candidate[]
  best: Candidate | null
  tierBests: Record<string, Candidate | null>
}
