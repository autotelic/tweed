/**
 * The runtime executor: last turns -> a handoff card.
 *
 * No LLM. Detect the handoff type (question / approval / blocked / failure /
 * finished / progress), extract the one true beat, and frame it with an
 * action-implying tag in the Anomaly brand register. Pure progress is dropped.
 */
import type { SessionInput } from "./types.ts"
import { writeHandoff, type HandoffResult } from "./handoff.ts"

const JUNK_TITLE = /^(test|testing|hello|hi|hey|yo|new session|untitled|empty|scratch|asdf|foo|bar)\b/i
const JUNK = /blood|bash command outputs|\/private\/tmp|\/tmp\/|blood-proof|token_blood|needle\.txt|sessions-test|room-e2e/i

export function isRealSession(input: SessionInput): boolean {
  const title = input.project + " " + (input.excerpt ?? "")
  if (JUNK_TITLE.test(input.project) || JUNK.test(title)) return false
  const hasUserTurn = (input.recent ?? []).some((t) => t.role === "user")
  return hasUserTurn
}

export function write(input: SessionInput, pack: unknown): HandoffResult {
  return writeHandoff(input, pack)
}
