import { Schema } from "effect"

/**
 * The wire shape the extension renders and the bridge writes to disk.
 *
 * Read defensively: a feed that fails to decode is treated as absent rather
 * than as a reason to stop. That is why every field the UI needs is required
 * and the optional ones are explicit.
 */

export const SessionSource = Schema.Literals(["pi", "opencode"])
export type SessionSource = typeof SessionSource.Type

export const SessionState = Schema.Literals([
  "working",
  "blocked",
  "idle",
  "unknown",
])
export type SessionState = typeof SessionState.Type

/** Why the agent is in the feed: what it needs from the person reading it. */
export type HandoffKind =
  | "question"
  | "approval"
  | "blocked"
  | "failure"
  | "finished"
  | "progress"

export const ActionId = Schema.Literals([
  "prompt",
  "continue",
  "approve",
  "inspect",
  "hold",
  "fork",
  "open",
])
export type ActionId = typeof ActionId.Type

export const Quote = Schema.Struct({
  label: Schema.String,
  text: Schema.String,
})
export type Quote = typeof Quote.Type

export const Author = Schema.Struct({
  name: Schema.String,
  handle: Schema.String,
  hue: Schema.Finite,
})
export type Author = typeof Author.Type

export const Metrics = Schema.Struct({
  model: Schema.optional(Schema.String),
  tokens: Schema.optional(Schema.Finite),
  cost: Schema.optional(Schema.Finite),
  tool: Schema.optional(Schema.String),
  messages: Schema.optional(Schema.Finite),
  tools: Schema.optional(Schema.Finite),
})
export type Metrics = typeof Metrics.Type

export const FeedDetail = Schema.Struct({
  title: Schema.String,
  lastText: Schema.String,
  lastTool: Schema.optional(Schema.String),
})
export type FeedDetail = typeof FeedDetail.Type

export const QuoteRelation = Schema.Literals([
  "delegated_to",
  "delegated_by",
  "child_of",
  "forked_from",
  "replied_to",
  "quoted",
])
export type QuoteRelation = typeof QuoteRelation.Type

export const QuotedSession = Schema.Struct({
  relation: QuoteRelation,
  sessionKey: Schema.String,
  source: SessionSource,
  sessionId: Schema.String,
  directory: Schema.optional(Schema.String),
  author: Author,
  status: SessionState,
  text: Schema.String,
  timestamp: Schema.Finite,
  available: Schema.Boolean,
  evidenceId: Schema.optional(Schema.String),
})
export type QuotedSession = typeof QuotedSession.Type

export const FeedItem = Schema.Struct({
  id: Schema.String,
  sessionKey: Schema.String,
  source: SessionSource,
  sessionId: Schema.String,
  directory: Schema.optional(Schema.String),
  author: Author,
  timestamp: Schema.Finite,
  text: Schema.String,
  spark: Schema.optional(Schema.String),
  detail: Schema.optional(FeedDetail),
  quote: Schema.optional(Schema.NullOr(Quote)),
  quoted: Schema.optional(Schema.NullOr(QuotedSession)),
  status: SessionState,
  metrics: Metrics,
  actions: Schema.Array(ActionId),
})
export type FeedItem = typeof FeedItem.Type

export const Feed = Schema.Struct({
  version: Schema.Literal(1),
  generatedAt: Schema.Finite,
  model: Schema.String,
  itemCount: Schema.Finite,
  items: Schema.Array(FeedItem),
  warnings: Schema.optional(Schema.Array(Schema.String)),
})
export type Feed = typeof Feed.Type

export const ActionRequest = Schema.Struct({
  itemId: Schema.String,
  action: ActionId,
  text: Schema.optional(Schema.String),
})
export type ActionRequest = typeof ActionRequest.Type

/** One session handed to the model. Mirrors `SessionSnapshot` minus internals. */
export interface SessionDigest {
  key: string
  source: SessionSource
  project: string
  state: SessionState
  model?: string
  title: string
  lastTool?: string
  tokens?: number
  cost?: number
  excerpt: string
}

export interface RecentTurn {
  role: "user" | "assistant" | "tool"
  text: string
  tool?: string
}

export interface SessionSnapshot {
  key: string
  source: SessionSource
  id: string
  title: string
  directory: string
  state: SessionState
  handoff?: HandoffKind
  model?: string
  updatedAt: number
  lastText: string
  lastTool?: string
  recent?: ReadonlyArray<RecentTurn>
  messageCount?: number
  toolCount?: number
  tokens?: number
  cost?: number
  quoted?: QuotedSession
}
