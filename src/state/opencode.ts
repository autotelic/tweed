import { Database } from "bun:sqlite"
import { existsSync } from "node:fs"
import { Effect } from "effect"
import type { SessionSnapshot, SessionState } from "../schema.ts"
import type { TweedConfig } from "../config.ts"

interface SessionRow {
  id: string
  title: string | null
  directory: string
  model: string | null
  time_updated: number
  cost: number
  tokens_input: number
  tokens_output: number
}

interface ModelRef {
  id?: string
  providerID?: string
}

const modelLabel = (raw: string | null): string | undefined => {
  if (raw === null || raw.length === 0) return undefined
  try {
    const parsed = JSON.parse(raw) as ModelRef
    return parsed.id
  } catch {
    return undefined
  }
}

/**
 * opencode has no live "idle/working" flag we can see from outside the TUI.
 * Recency is the honest proxy: a session touched in the last two minutes is
 * treated as running, everything else as parked. The extension shows the raw
 * status, so this guess is at least visible rather than silently authoritative.
 */
const stateOf = (updatedAt: number, now: number): SessionState =>
  now - updatedAt < 120_000 ? "working" : "idle"

const excluded = (cfg: TweedConfig, directory: string): boolean =>
  cfg.excludeDirectories.some((dir) => directory === dir || directory.startsWith(dir + "/"))

export const collectOpencodeSessions = (
  cfg: TweedConfig,
  now = Date.now(),
): Effect.Effect<ReadonlyArray<SessionSnapshot>> =>
  Effect.gen(function* () {
    if (!existsSync(cfg.opencodeDb)) return []

    const rows = yield* Effect.try({
      try: () => {
        const db = new Database(cfg.opencodeDb, { readonly: true })
        try {
          const cutoff = now - cfg.lookbackHours * 3600_000
          const sessions = db
            .query<SessionRow, [number, number]>(
              `select id, title, directory, model, time_updated, cost,
                      tokens_input, tokens_output
                 from session_v2
                where time_updated >= ?
                  and parent_id is null
                  and (time_archived is null or time_archived = 0)
                order by time_updated desc
                limit ?`,
            )
            .all(cutoff, cfg.maxSessions * 3)

          const lastTextV2 = db.query<{ text: string | null }, [string]>(
            `select json_extract(data, '$.text') as text
               from session_part
              where session_id = ?
                and type = 'text'
                and length(json_extract(data, '$.text')) > 20
              order by time_created desc
              limit 1`,
          )
          const lastToolV2 = db.query<{ tool: string | null }, [string]>(
            `select json_extract(data, '$.name') as tool
               from session_part
              where session_id = ?
                and type = 'tool'
              order by time_created desc
              limit 1`,
          )
          // Sessions written before the v2 split still live in message/part.
          const lastTextV1 = db.query<{ text: string | null }, [string]>(
            `select json_extract(data, '$.text') as text
               from part
              where session_id = ?
                and json_extract(data, '$.type') = 'text'
                and length(json_extract(data, '$.text')) > 20
              order by time_created desc
              limit 1`,
          )
          const lastToolV1 = db.query<{ tool: string | null }, [string]>(
            `select json_extract(data, '$.tool') as tool
               from part
              where session_id = ?
                and json_extract(data, '$.type') = 'tool'
              order by time_created desc
              limit 1`,
          )
          const messageCountV2 = db.query<{ n: number }, [string]>(
            `select count(*) as n from session_message where session_id = ?`,
          )
          const toolCountV2 = db.query<{ n: number }, [string]>(
            `select count(*) as n from session_part where session_id = ? and type = 'tool'`,
          )
          const toolCountV1 = db.query<{ n: number }, [string]>(
            `select count(*) as n from part
              where session_id = ? and json_extract(data, '$.type') = 'tool'`,
          )

          return sessions.map((row) => {
            const text =
              lastTextV2.get(row.id)?.text ?? lastTextV1.get(row.id)?.text ?? ""
            const tool =
              lastToolV2.get(row.id)?.tool ?? lastToolV1.get(row.id)?.tool ?? undefined
            const messageCount = messageCountV2.get(row.id)?.n ?? 0
            const toolCount = toolCountV2.get(row.id)?.n ?? toolCountV1.get(row.id)?.n ?? 0
            return {
              key: `opencode:${row.id}`,
              source: "opencode" as const,
              id: row.id,
              title: row.title?.trim() || "Untitled session",
              directory: row.directory,
              state: stateOf(row.time_updated, now),
              model: modelLabel(row.model),
              updatedAt: row.time_updated,
              lastText: text,
              lastTool: tool,
              messageCount,
              toolCount,
              tokens: (row.tokens_input ?? 0) + (row.tokens_output ?? 0),
              cost: row.cost ?? 0,
            } satisfies SessionSnapshot
          })
        } finally {
          db.close()
        }
      },
      catch: (cause) => cause,
    })

    return rows.filter((row) => !excluded(cfg, row.directory))
  }).pipe(Effect.orElseSucceed(() => [] as ReadonlyArray<SessionSnapshot>))
