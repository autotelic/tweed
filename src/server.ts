import { Effect, Result, Schema } from "effect"
import { appendFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { loadConfig, feedPath, type TweedConfig } from "./config.ts"
import { generateFeed } from "./generate.ts"
import { readFeed, writeFeed } from "./feed.ts"
import { performAction } from "./actions.ts"
import { ActionRequest, type Feed } from "./schema.ts"
import { timeAgo } from "./util.ts"

const ALLOWED_ORIGIN = (origin: string | null): string | undefined => {
  if (origin === null) return undefined
  if (origin.startsWith("chrome-extension://")) return origin
  if (origin === "https://x.com" || origin === "https://twitter.com") return origin
  // Local harness pages (scripts/mock-timeline.html) are useful for checking the
  // renderer without loading the extension; they are still this machine only.
  if (origin.startsWith("http://127.0.0.1:") || origin.startsWith("http://localhost:")) {
    return origin
  }
  return undefined
}

const json = (
  body: unknown,
  status = 200,
  origin?: string,
): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...(origin === undefined ? {} : { "Access-Control-Allow-Origin": origin }),
    },
  })

const emptyFeed = (cfg: TweedConfig): Feed => ({
  version: 1,
  generatedAt: 0,
  model: cfg.model,
  itemCount: 0,
  items: [],
  warnings: ["no feed generated yet"],
})

const WRITER_ROOT = join(process.cwd(), "research", "writer")

const contentType = (path: string): string => {
  if (path.endsWith(".html")) return "text/html; charset=utf-8"
  if (path.endsWith(".js")) return "text/javascript; charset=utf-8"
  if (path.endsWith(".json")) return "application/json; charset=utf-8"
  if (path.endsWith(".wasm")) return "application/wasm"
  if (path.endsWith(".onnx")) return "application/octet-stream"
  if (path.endsWith(".jinja") || path.endsWith(".txt")) return "text/plain; charset=utf-8"
  return "application/octet-stream"
}

const serveWriter = async (request: Request, url: URL): Promise<Response> => {
  let rel = decodeURIComponent(url.pathname.slice("/writer".length)).replace(/^\/+/, "")
  if (rel.length === 0 || rel.endsWith("/")) rel += "index.html"
  const path = join(WRITER_ROOT, rel)
  if (!path.startsWith(WRITER_ROOT)) return new Response("not found", { status: 404 })
  const file = Bun.file(path)
  if (!(await file.exists())) return new Response("not found", { status: 404 })

  const headers: Record<string, string> = {
    "Content-Type": contentType(path),
    "Cache-Control": "no-store",
    "Accept-Ranges": "bytes",
  }
  const range = request.headers.get("range")
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
    if (match) {
      const start = match[1] ? Number(match[1]) : 0
      const end = match[2] ? Number(match[2]) : file.size - 1
      if (start >= 0 && end >= start && start < file.size) {
        return new Response(file.slice(start, end + 1), {
          status: 206,
          headers: {
            ...headers,
            "Content-Range": `bytes ${start}-${end}/${file.size}`,
            "Content-Length": String(end - start + 1),
          },
        })
      }
    }
  }
  return new Response(file, {
    headers: { ...headers, "Content-Length": String(file.size) },
  })
}

export interface Bridge {
  readonly server: ReturnType<typeof Bun.serve>
  readonly stop: () => void
}

export const startServer = async (cfg: TweedConfig): Promise<Bridge> => {
  let inFlight: Promise<Feed> | undefined
  let lastError: string | undefined

  const regenerate = (): Promise<Feed> => {
    if (inFlight !== undefined) return inFlight
    inFlight = Effect.runPromise(generateFeed(cfg))
      .then(async (feed) => {
        await Effect.runPromise(writeFeed(cfg, feed))
        lastError = undefined
        return feed
      })
      .catch((cause: unknown) => {
        lastError = cause instanceof Error ? cause.message : String(cause)
        throw cause
      })
      .finally(() => {
        inFlight = undefined
      })
    return inFlight
  }

  // A cold start with a stale feed should answer with fresh content rather
  // than making the first browser tab wait for the interval.
  const existing = await Effect.runPromise(readFeed(cfg))
  const stale =
    existing === undefined ||
    Date.now() - existing.generatedAt > cfg.intervalMinutes * 60_000
  if (stale) {
    regenerate().catch((cause) => {
      lastError = cause instanceof Error ? cause.message : String(cause)
      console.error("[tweed] initial generation failed:", lastError)
    })
  }

  const timer = setInterval(
    () => {
      regenerate().catch((cause) => {
        lastError = cause instanceof Error ? cause.message : String(cause)
        console.error("[tweed] scheduled generation failed:", lastError)
      })
    },
    Math.max(1, cfg.intervalMinutes) * 60_000,
  )
  timer.unref?.()

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: cfg.port,
    // A generation pass can take longer than Bun's 10s default (spark model,
    // then Tinker); the extension's /api/generate call must not be cut off.
    idleTimeout: 255,
    async fetch(request) {
      const url = new URL(request.url)
      const origin = ALLOWED_ORIGIN(request.headers.get("origin"))

      if (url.pathname === "/writer" || url.pathname.startsWith("/writer/")) {
        return serveWriter(request, url)
      }

      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            ...(origin === undefined ? {} : { "Access-Control-Allow-Origin": origin }),
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type",
            "Access-Control-Max-Age": "86400",
          },
        })
      }

      if (url.pathname === "/api/health") {
        return json(
          {
            ok: true,
            port: cfg.port,
            feedPath: feedPath(cfg),
            writer: cfg.writer,
            model: cfg.writer === "ollama" ? cfg.ollamaModel : cfg.model,
            sparkModel: cfg.model,
            intervalMinutes: cfg.intervalMinutes,
            lastError,
          },
          200,
          origin,
        )
      }

      if (url.pathname === "/api/feed" && request.method === "GET") {
        console.log(`[tweed] feed request from ${origin ?? "no-origin"}`)
        const feed = (await Effect.runPromise(readFeed(cfg))) ?? emptyFeed(cfg)
        return json(feed, 200, origin)
      }

      if (url.pathname === "/api/generate" && request.method === "POST") {
        try {
          const feed = await regenerate()
          return json(feed, 200, origin)
        } catch (cause) {
          return json(
            { ok: false, message: cause instanceof Error ? cause.message : String(cause) },
            500,
            origin,
          )
        }
      }

      if (url.pathname === "/api/collect" && request.method === "POST") {
        try {
          const body = (await request.json()) as { tweets?: unknown }
          const tweets = Array.isArray(body.tweets) ? body.tweets : []
          const dir = join(process.cwd(), "research", "corpus")
          mkdirSync(dir, { recursive: true })
          const path = join(dir, "anomaly-tweets.jsonl")
          let count = 0
          for (const tweet of tweets) {
            if (tweet === null || typeof tweet !== "object") continue
            const row = tweet as { handle?: unknown; text?: unknown; time?: unknown }
            if (typeof row.text !== "string" || typeof row.handle !== "string") continue
            if (row.text.trim().length === 0) continue
            appendFileSync(
              path,
              JSON.stringify({
                handle: row.handle,
                text: row.text,
                time: typeof row.time === "string" ? row.time : "",
              }) + "\n",
            )
            count += 1
          }
          return json({ ok: true, count }, 200, origin)
        } catch (cause) {
          return json(
            { ok: false, message: cause instanceof Error ? cause.message : String(cause) },
            400,
            origin,
          )
        }
      }

      if (url.pathname === "/api/action" && request.method === "POST") {        let body: unknown
        try {
          body = await request.json()
        } catch {
          return json({ ok: false, message: "invalid JSON body" }, 400, origin)
        }
        const decoded = Schema.decodeUnknownResult(ActionRequest)(body)
        if (Result.isFailure(decoded)) {
          return json({ ok: false, message: "invalid action request" }, 400, origin)
        }
        const feed = (await Effect.runPromise(readFeed(cfg))) ?? emptyFeed(cfg)
        const result = await Effect.runPromise(performAction(cfg, feed, decoded.success))
        return json(result, result.ok ? 200 : 400, origin)
      }

      if (url.pathname === "/") {
        const feed = await Effect.runPromise(readFeed(cfg))
        return new Response(
          [
            "tweed bridge",
            "",
            `feed:     ${feed?.itemCount ?? 0} items, generated ${feed ? timeAgo(feed.generatedAt) : "never"} ago`,
            `model:    ${cfg.model}`,
            `feed file ${feedPath(cfg)}`,
            "",
            "endpoints: GET /api/feed, POST /api/generate, POST /api/action",
          ].join("\n"),
          { headers: { "Content-Type": "text/plain; charset=utf-8" } },
        )
      }

      return json({ ok: false, message: "not found" }, 404, origin)
    },
  })

  return {
    server,
    stop: () => {
      clearInterval(timer)
      server.stop(true)
    },
  }
}

export const runServer = async (): Promise<void> => {
  const cfg = loadConfig()
  const bridge = await startServer(cfg)
  console.log(`[tweed] bridge on http://127.0.0.1:${bridge.server.port}`)
  console.log(`[tweed] regenerating every ${cfg.intervalMinutes}m via ${cfg.model}`)
}
