import { Effect } from "effect"
import type { TweedConfig } from "../config.ts"
import type { SessionSnapshot } from "../schema.ts"
import { collectPiSessions } from "./pi.ts"
import { collectOpencodeSessions } from "./opencode.ts"

export interface CollectResult {
  sessions: ReadonlyArray<SessionSnapshot>
  warnings: ReadonlyArray<string>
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
    const sessions = [...pi, ...opencode]
      .filter((session) => {
        if (seen.has(session.key)) return false
        seen.add(session.key)
        return true
      })
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, cfg.maxSessions)

    return { sessions, warnings }
  })
