import { Effect } from "effect"
import { homedir } from "node:os"
import type { TweedConfig } from "../config.ts"
import type { SessionSnapshot } from "../schema.ts"
import { detectHandoff, handoffRank } from "../handoff.ts"
import { collectPiSessions } from "./pi.ts"
import { collectOpencodeSessions } from "./opencode.ts"

export interface CollectResult {
  sessions: ReadonlyArray<SessionSnapshot>
  warnings: ReadonlyArray<string>
}

const home = homedir()

/**
 * Test harnesses, fixtures, and throwaway benchmarks are not work worth
 * tweeting. They also poison the voice: a session about a fake token produces
 * a post about a fake token, which reads as nonsense to anyone else.
 */
const isJunk = (session: SessionSnapshot): boolean => {
  const directory = session.directory ?? ""
  if (directory === home) return true
  if (/^(?:\/tmp|\/private\/tmp)(?:\/|$)/.test(directory)) return true
  if (/\/(?:blood-proof|bench(?:mark)?|fixtures?|sandbox|playground|testdata)(?:\/|$)/i.test(directory)) {
    return true
  }
  if (/^(?:bash command outputs?|find token|test(?:ing)?|bench(?:mark)?|fixture|untitled|debug)\b/i.test(session.title)) {
    return true
  }
  for (const turn of session.recent ?? []) {
    if (/\bTOKEN_BLOOD|blood-proof|1\+1\b/.test(turn.text)) return true
  }
  if ((session.messageCount ?? 0) > 0 && (session.messageCount ?? 0) < 3) return true
  return false
}

/**
 * Both sources are independent and both degrade to an empty list, so one
 * missing integration never hides the other. Ordering is "most recently
 * touched first", which is also the order the model writes in.
 */
export const collectSessions = (
  cfg: TweedConfig,
  now = Date.now(),
): Effect.Effect<CollectResult> =>
  Effect.gen(function* () {
    const [pi, opencode] = yield* Effect.all(
      [collectPiSessions(cfg, now), collectOpencodeSessions(cfg, now)],
      { concurrency: "unbounded" },
    )

    const warnings: string[] = []
    if (pi.length === 0) warnings.push("pi: no connected sessions")
    if (opencode.length === 0) warnings.push("opencode: no recent sessions")

    const seen = new Set<string>()
    const merged = [...pi, ...opencode].filter((session) => {
      if (seen.has(session.key)) return false
      seen.add(session.key)
      return true
    })
    const real = merged.filter((session) => !isJunk(session))
    if (real.length < merged.length) {
      warnings.push(`filtered ${merged.length - real.length} test sessions`)
    }
    const withHandoff = real.map((session) => ({
      ...session,
      handoff: detectHandoff(session),
    }))
    // If anything needs a human, surface it first; the rest still fills the
    // timeline so the feed is not empty.
    const sessions = withHandoff
      .sort(
        (a, b) =>
          handoffRank(b.handoff) - handoffRank(a.handoff) || b.updatedAt - a.updatedAt,
      )
      .slice(0, cfg.maxSessions)

    return { sessions, warnings }
  })
