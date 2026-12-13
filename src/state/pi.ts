import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { Effect } from "effect"
import type { RecentTurn, SessionSnapshot, SessionState } from "../schema.ts"
import type { TweedConfig } from "../config.ts"

interface IntercomRow {
  id: string
  shortId: string
  model: string
  state: SessionState
  directory: string
}

interface ParsedTranscript {
  title: string
  lastText: string
  lastTool?: string
  updatedAt: number
  messageCount: number
  toolCount: number
  recent: RecentTurn[]
  directory?: string
}

const normalizeState = (raw: string | undefined): SessionState => {
  switch (raw) {
    case "working":
    case "thinking":
    case "running":
      return "working"
    case "blocked":
    case "waiting":
    case "needs-input":
      return "blocked"
    case "idle":
    case "done":
      return "idle"
    default:
      return "unknown"
  }
}

/**
 * The live session list comes from pi-intercom: it sees only sessions that
 * have the extension loaded and a broker connection, which is exactly the set
 * that can also receive a control message later.
 */
export const listIntercomSessions = (
  cfg: TweedConfig,
): Effect.Effect<ReadonlyArray<IntercomRow>> =>
  Effect.gen(function* () {
    if (!existsSync(cfg.piIntercomCli)) return []
    const out = yield* Effect.tryPromise({
      try: async () => {
        const proc = Bun.spawn(["node", cfg.piIntercomCli, "list"], {
          stdout: "pipe",
          stderr: "ignore",
          env: { ...process.env },
        })
        const text = await new Response(proc.stdout).text()
        await proc.exited
        return text
      },
      catch: (cause) => cause,
    })
    return out
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line): IntercomRow => {
        const [id = "", shortId = "", model = "", state, ...rest] = line.split("\t")
        return {
          id,
          shortId,
          model,
          state: normalizeState(state),
          directory: rest.join("\t"),
        }
      })
      .filter((row) => row.id.length > 0 && row.shortId.length > 0)
  }).pipe(Effect.orElseSucceed(() => [] as ReadonlyArray<IntercomRow>))

const excluded = (cfg: TweedConfig, directory: string): boolean =>
  cfg.excludeDirectories.some((dir) => directory === dir || directory.startsWith(dir + "/"))

const transcriptCache = new Map<
  string,
  { mtimeMs: number; size: number; parsed: ParsedTranscript }
>()

/** Finds the JSONL transcript for a session id prefix. */
const findSessionFile = (cfg: TweedConfig, shortId: string): string | undefined => {
  const needle = `_${shortId}-`
  const stack = [cfg.piSessionsDir]
  while (stack.length > 0) {
    const dir = stack.pop()
    if (dir === undefined) break
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        stack.push(path)
      } else if (entry.name.includes(needle) && entry.name.endsWith(".jsonl")) {
        return path
      }
    }
  }
  return undefined
}

const parseTranscript = (path: string): ParsedTranscript => {
  const st = statSync(path)
  const cached = transcriptCache.get(path)
  if (cached !== undefined && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.parsed
  }

  let title = ""
  let lastText = ""
  let lastTool: string | undefined
  let updatedAt = st.mtimeMs
  let messageCount = 0
  let toolCount = 0
  let directory: string | undefined
  const recent: RecentTurn[] = []
  const pushTurn = (turn: RecentTurn) => {
    recent.push(turn)
    if (recent.length > 4) recent.shift()
  }

  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (line.trim().length === 0) continue
    let row: any
    try {
      row = JSON.parse(line)
    } catch {
      continue
    }
    if (row.type === "session") {
      directory = row.cwd
      if (row.timestamp) updatedAt = Date.parse(row.timestamp) || updatedAt
      continue
    }
    if (row.type !== "message" || row.message === undefined) continue
    messageCount++
    if (row.timestamp) updatedAt = Date.parse(row.timestamp) || updatedAt

    const msg = row.message
    const parts: ReadonlyArray<any> = Array.isArray(msg.content)
      ? msg.content
      : typeof msg.content === "string"
        ? [{ type: "text", text: msg.content }]
        : []

    if (msg.role === "user" && title.length === 0) {
      const first = parts.find((p) => p.type === "text" && p.text?.trim())
      if (first !== undefined) title = String(first.text).trim()
    }
    if (msg.role === "user") {
      const first = parts.find((p) => p.type === "text" && p.text?.trim())
      if (first !== undefined) {
        pushTurn({ role: "user", text: String(first.text).slice(0, 600) })
      }
    }
    if (msg.role === "assistant") {
      for (const part of parts) {
        if (part.type === "toolCall") {
          toolCount += 1
          if (typeof part.name === "string") {
            lastTool = part.name
            pushTurn({ role: "tool", text: part.name, tool: part.name })
          }
        }
        if (part.type === "text" && part.text?.trim()) {
          lastText = part.text
          pushTurn({ role: "assistant", text: String(part.text).slice(0, 600) })
        }
      }
    }
    if (msg.role === "toolResult") {
      const first = parts.find((p) => p.type === "text" && p.text?.trim())
      if (first !== undefined) {
        pushTurn({ role: "tool", text: String(first.text).slice(0, 400) })
      }
    }
  }

  const directoryName = directory?.split("/").filter(Boolean).pop()
  const cleanTitle =
    title.length > 0 && !/^https?:\/\//i.test(title) && title.length <= 120
      ? title
      : directoryName ?? "Untitled session"

  const parsed: ParsedTranscript = {
    title: cleanTitle.slice(0, 160) || "Untitled session",
    lastText: lastText.trim(),
    lastTool,
    updatedAt,
    messageCount,
    toolCount,
    recent,
    directory,
  }
  transcriptCache.set(path, { mtimeMs: st.mtimeMs, size: st.size, parsed })
  return parsed
}

export const collectPiSessions = (
  cfg: TweedConfig,
  now = Date.now(),
): Effect.Effect<ReadonlyArray<SessionSnapshot>> =>
  Effect.gen(function* () {
    const rows = yield* listIntercomSessions(cfg)
    const cutoff = now - cfg.lookbackHours * 3600_000

    const sessions: SessionSnapshot[] = []
    for (const row of rows) {
      const file = findSessionFile(cfg, row.shortId)
      const parsed = file === undefined ? undefined : parseTranscript(file)
      const directory = row.directory || parsed?.directory || ""
      if (excluded(cfg, directory)) continue
      const updatedAt = parsed?.updatedAt ?? now
      if (updatedAt < cutoff) continue
      sessions.push({
        key: `pi:${row.shortId}`,
        source: "pi",
        id: row.id,
        title: parsed?.title ?? "Untitled session",
        directory,
        state: row.state,
        model: row.model,
        updatedAt,
        lastText: parsed?.lastText ?? "",
        lastTool: parsed?.lastTool,
        messageCount: parsed?.messageCount,
        toolCount: parsed?.toolCount,
        recent: parsed?.recent,
      })
    }
    return sessions
  })
