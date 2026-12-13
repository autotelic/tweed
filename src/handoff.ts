import type { HandoffKind, SessionSnapshot } from "./schema.ts"

const clean = (text: string): string =>
  text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/\*\*|__/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim()

const APPROVAL =
  /\b(?:want me to|shall i|should i|may i|ok(?:ay)? to|approve|confirm|do you want|would you like|can i|mind if i|ready for me to)\b/i
const BLOCKED =
  /\b(?:blocked|waiting on|need(?:s|ed)? (?:a |your )?(?:credential|token|approval|permission|decision)|missing (?:a )?(?:token|credential|key)|can'?t continue|cannot continue|need your input)\b/i
const FAILURE =
  /\b(?:failed|fail(?:ing|s)?|broke(?:n)?|crashed?|doesn'?t work|not working|tests? (?:are )?red|build (?:is )?red)\b/i
const FINISHED =
  /\b(?:shipped|fixed|passing|all green|merged|complete[d]?|landed|works now|it'?s live|is live)\b/i
const GENERIC_QUESTION =
  /^(?:does that (?:make sense|work)|any questions|anything else|what do you think|sound good)\??$/i

const sentences = (text: string): ReadonlyArray<string> =>
  clean(text)
    .split(/(?<=[.!?])\s+|\s*\n+\s*/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)

const lastQuestion = (text: string): string | undefined => {
  const found = sentences(text)
    .filter((part) => part.endsWith("?"))
    .filter((part) => !GENERIC_QUESTION.test(part))
    // Relative clauses and quoted questions are not a handoff.
    .filter((part) => !/^(?:which|that|who|where|whose)\b/i.test(part))
    .filter(
      (part) =>
        /\b(?:you|your|want me|shall i|should i|can i|ok(?:ay)? to|approve|confirm|do you|would you|mind if|ready for)\b/i.test(part) ||
        /^(?:should|shall|can|could|do|does|is|are|would|will|want|what|how|why|when|where)\b/i.test(part),
    )
  return found.at(-1)
}

export const detectHandoff = (session: SessionSnapshot): HandoffKind => {
  const lastTurn = session.recent?.at(-1)
  // The user already spoke last; the agent has not handed anything back yet.
  if (lastTurn?.role === "user") return "progress"

  const text = clean(session.lastText)
  const combined = clean(
    `${session.lastText}\n${(session.recent ?? [])
      .filter((turn) => turn.role !== "tool")
      .map((turn) => turn.text)
      .join("\n")}`,
  )
  if (text.length === 0 && combined.length === 0) return "progress"
  if (session.state === "blocked") return "blocked"
  const last = sentences(text).at(-1) ?? text
  if (APPROVAL.test(last)) return "approval"
  if (lastQuestion(text) !== undefined) return "question"
  if (BLOCKED.test(combined)) return "blocked"
  if (FAILURE.test(combined)) return "failure"
  if (FINISHED.test(combined)) return "finished"
  return "progress"
}

export const handoffRank = (handoff: HandoffKind): number => {
  switch (handoff) {
    case "question":
    case "approval":
      return 5
    case "blocked":
      return 4
    case "failure":
      return 3
    case "finished":
      return 2
    default:
      return 1
  }
}

/**
 * The line the feed should show. When the agent is asking for something, the
 * question itself is the post: it is true, it is the handoff, and replying in
 * the composer is the obvious action. Otherwise state the true beat and the
 * one thing the reader can do about it.
 */
export const handoffAction = (handoff: HandoffKind): string | undefined => {
  switch (handoff) {
    case "approval":
      return "approve or tell me to ship."
    case "blocked":
      return "blocked on you."
    case "failure":
      return "this needs a fix."
    case "finished":
      return "review and merge."
    default:
      return undefined
  }
}

export const handoffLine = (session: SessionSnapshot, fallback: string): string => {
  const handoff = session.handoff ?? detectHandoff(session)
  if (handoff === "question" || handoff === "approval") {
    const question = lastQuestion(session.lastText)
    if (question !== undefined && question.length >= 20 && question.length <= 220) {
      const action = handoff === "approval" ? handoffAction(handoff) : undefined
      return action !== undefined ? `${question}\n${action}` : question
    }
  }
  const action = handoffAction(handoff)
  if (action === undefined) return fallback
  return fallback.length > 0 ? `${fallback}\n${action}` : action
}
