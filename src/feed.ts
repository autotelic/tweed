import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { Effect, Schema } from "effect"
import { feedPath, type TweedConfig } from "./config.ts"
import { Feed } from "./schema.ts"

/**
 * A missing feed is a normal first-run state. A corrupt one is also just
 * absence: the extension shows "waiting for the first pass" rather than an
 * error, and the next generation overwrites it.
 */
export const readFeed = (cfg: TweedConfig): Effect.Effect<Feed | undefined> =>
  Effect.sync(() => {
    const path = feedPath(cfg)
    if (!existsSync(path)) return undefined
    try {
      const raw = JSON.parse(readFileSync(path, "utf8"))
      return Schema.decodeUnknownSync(Feed)(raw)
    } catch {
      return undefined
    }
  })

/** Write-then-rename, so the extension never reads a half-written file. */
export const writeFeed = (cfg: TweedConfig, feed: Feed): Effect.Effect<void> =>
  Effect.sync(() => {
    const path = feedPath(cfg)
    const tmp = `${path}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify(feed, null, 2) + "\n")
    renameSync(tmp, path)
  })
