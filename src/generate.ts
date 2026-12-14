import { Effect, Result } from "effect"
import { basename } from "node:path"
import { readSecrets, type TweedConfig } from "./config.ts"
import type {
  Feed,
  FeedItem,
  SessionDigest,
  SessionSnapshot,
} from "./schema.ts"
import { collectSessions } from "./state/collect.ts"
import { complete } from "./llm.ts"
import { beatScore, bestBeat, makeSparks, writeSparksWithOllama, writeWithInkling, writeWithOllama, type Spark, type SparkDigest } from "./writer.ts"
import { handoffLine } from "./handoff.ts"
import { VOICE_PACK } from "./voicepack/pack.ts"
import { writeHandoff } from "./voicepack/handoff.ts"
import { generatePunchline } from "./punchline.ts"
import { authorFor, clamp, hash } from "./util.ts"

interface GeneratedPost {
  key: string
  text: string
  quote?: { label: string; text: string } | null
}

const SYSTEM = `You are the ghostwriter for "tweed", a fake Twitter timeline where every post is a status update from a local coding agent (pi or opencode) working on this machine.

You receive a JSON array of sessions. Write exactly one post per session, in the same order. Each post is written in the agent's first person voice about the work in progress.

Voice: specific, deadpan, technical, mildly self-deprecating. Like a developer live-tweeting a long build. No hashtags. No emoji unless it earns its place. Never invent files, commands, numbers, results, or outcomes that are not in the digest. If the excerpt is thin, write about what the agent is waiting on or what it just tried. Do not mention that you are an AI or that this is generated.

Rules:
- "text" is at most 240 characters.
- "quote" is optional. When present it is one short verbatim-ish fragment from the excerpt (at most 160 characters) with a label such as "last output", "diff", "tool call", or "waiting on".
- Return strict JSON with no markdown and no commentary:
{"posts":[{"key":"...","text":"...","quote":null}]}`

const digestOf = (session: SessionSnapshot): SessionDigest => ({
  key: session.key,
  source: session.source,
  project: basename(session.directory) || "workspace",
  state: session.state,
  model: session.model,
  title: session.title,
  lastTool: session.lastTool,
  tokens: session.tokens,
  cost: session.cost,
  excerpt: clamp(session.lastText, 900),
})

const parsePosts = (raw: string): ReadonlyArray<GeneratedPost> => {
  const withoutFence = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/, "")
    .trim()
  const start = withoutFence.indexOf("{")
  const end = withoutFence.lastIndexOf("}")
  if (start < 0 || end <= start) throw new Error("no JSON object in model output")
  const parsed = JSON.parse(withoutFence.slice(start, end + 1)) as {
    posts?: ReadonlyArray<Partial<GeneratedPost>>
  }
  if (!Array.isArray(parsed.posts)) throw new Error("model output has no posts array")
  return parsed.posts
    .filter((post) => typeof post.key === "string" && typeof post.text === "string")
    .map((post) => ({
      key: post.key as string,
      text: post.text as string,
      quote:
        post.quote !== null &&
        post.quote !== undefined &&
        typeof post.quote.label === "string" &&
        typeof post.quote.text === "string"
          ? { label: post.quote.label, text: post.quote.text }
          : null,
    }))
}

const fallbackText = (session: SessionSnapshot): string => {
  const opening =
    session.state === "working"
      ? "Still in the loop"
      : session.state === "blocked"
        ? "Blocked"
        : "Parked for now"
  const body = clamp(session.lastText, 170)
  return body.length > 0
    ? `${opening}: ${session.title}. ${body}`
    : `${opening}: ${session.title}.`
}

const fallbackPost = (session: SessionSnapshot): GeneratedPost => ({
  key: session.key,
  text: clamp(fallbackText(session), 240),
  quote:
    session.lastText.length > 0
      ? { label: session.lastTool ? `${session.lastTool} output` : "last output", text: clamp(session.lastText, 160) }
      : null,
})

const toItem = (session: SessionSnapshot, post: GeneratedPost, spark?: string): FeedItem => ({
  id: `tw_${hash(`${session.key}:${post.text}`).slice(0, 12)}`,
  sessionKey: session.key,
  source: session.source,
  sessionId: session.id,
  directory: session.directory,
  author: authorFor(session),
  timestamp: session.updatedAt,
  text: clamp(post.text, 240),
  ...(spark ? { spark } : {}),
  detail: {
    title: clamp(session.title, 400),
    lastText: clamp(session.lastText, 3000),
    lastTool: session.lastTool,
  },
  quote: post.quote ?? null,
  quoted: session.quoted ?? null,
  status: session.state,
  metrics: {
    model: session.model,
    tokens: session.tokens,
    cost: session.cost,
    tool: session.lastTool,
    messages: session.messageCount,
    tools: session.toolCount,
  },
  actions: actionsFor(session.handoff),
})

/**
 * The needed action leads the row. A question wants a reply, an approval wants
 * the heart, a blockage wants the fork (hand it off), work in progress wants
 * continue. The other three stay present, X-style.
 */
const actionsFor = (handoff: SessionSnapshot["handoff"]) => {
  switch (handoff) {
    case "approval":
    case "finished":
      return ["approve", "prompt", "continue", "fork"] as const
    case "blocked":
    case "failure":
      return ["fork", "prompt", "continue", "approve"] as const
    case "question":
      return ["prompt", "continue", "approve", "fork"] as const
    default:
      return ["continue", "prompt", "approve", "fork"] as const
  }
}

export const generateFeed = (cfg: TweedConfig): Effect.Effect<Feed> =>
  Effect.gen(function* () {
    const { sessions: collected, warnings } = yield* collectSessions(cfg)
    const sourceText = (session: SessionSnapshot): string =>
      `${(session.recent ?? [])
        .filter((turn) => turn.role !== "tool")
        .map((turn) => turn.text)
        .join("\n")}\n${session.lastText}`
    // Do not post a session with nothing concrete in it. A boring status update
    // is worse than an empty slot, and the feed can fill in on the next pass.
    const withMaterial = collected.filter((session) => {
      const beat = bestBeat(sourceText(session))
      return beat.length > 0 && beatScore(beat) >= 3
    })
    const sessions = withMaterial.length > 0 ? withMaterial : collected
    const startedAt = Date.now()

    if (sessions.length === 0) {
      return {
        version: 1 as const,
        generatedAt: startedAt,
        model: cfg.model,
        itemCount: 0,
        items: [],
        warnings: [...warnings, "nothing to tweet yet"],
      }
    }

    const digests = sessions.map(digestOf)
    const sparkDigests = sessions.map((session) => {
      const digest = digestOf(session)
      return {
        key: digest.key,
        source: digest.source,
        project: digest.project,
        state: digest.state,
        lastTool: digest.lastTool,
        excerpt: digest.excerpt,
        recent: session.recent,
      }
    })
    const sparkFor = (
      config: TweedConfig,
      digests: ReadonlyArray<SparkDigest>,
    ): Effect.Effect<ReadonlyArray<Spark>, import("./llm.ts").LlmError | import("./writer.ts").WriterError> =>
      config.sparkWriter === "ollama"
        ? writeSparksWithOllama(config, digests)
        : makeSparks(config, digests)
    let writerName = cfg.model
    const generationWarnings = [...warnings]
    let items: FeedItem[] | undefined

    if (cfg.writer === "beat") {
      const planned = sessions.map((session) => {
        const beat = bestBeat(sourceText(session)) || fallbackPost(session).text
        const pack = writeHandoff(
          {
            key: session.key,
            source: session.source,
            project: basename(session.directory ?? "") || session.title,
            title: session.title,
            state: session.state,
            lastTool: session.lastTool,
            excerpt: session.lastText,
            recent: session.recent === undefined ? undefined : [...session.recent],
          },
          VOICE_PACK,
          session.handoff,
        )
        const base =
          pack.dropped || pack.post.length < 20
            ? handoffLine(session, beat)
            : pack.post
        const fact = pack.beat.length > 0 ? pack.beat : beat
        return { session, beat: fact, base, label: pack.type }
      })
      const punchlines = yield* Effect.forEach(
        planned,
        (item) =>
          Effect.promise(() =>
            generatePunchline(cfg, {
              label: item.label,
              beat: item.beat,
              project: basename(item.session.directory ?? "") || item.session.title,
              context: item.session.lastText.slice(0, 600),
            }),
          ),
        { concurrency: 4 },
      )
      items = planned.map((item, index) => {
        const punchline = punchlines[index]
        const usePunchline =
          punchline !== null && punchline !== undefined && item.label !== "question" && item.beat.length > 0
        return toItem(item.session, {
          key: item.session.key,
          text: usePunchline ? `${item.beat}\n${punchline.punchline}` : item.base,
          quote: null,
        })
      })
      writerName = punchlines.some((result) => result !== null)
        ? "voicepack:4.6kb+punchline"
        : "voicepack:4.6kb"
    }

    if (cfg.writer === "spark") {
      const sparksResult = yield* Effect.result(sparkFor(cfg, sparkDigests))
      if (Result.isFailure(sparksResult)) {
        generationWarnings.push(`sparks: ${sparksResult.failure.message}`)
      } else {
        const sparkByKey = new Map(sparksResult.success.map((spark) => [spark.key, spark]))
        const ordered = sessions.map((session) => {
          const spark = sparkByKey.get(session.key)
          return (
            spark ?? {
              key: session.key,
              spark: clamp(`${session.title}. ${session.lastText}`, 140),
            }
          )
        })
        items = sessions.map((session, index) =>
          toItem(session, {
            key: session.key,
            text: ordered[index]?.spark || fallbackPost(session).text,
            quote: null,
          }),
        )
        writerName = `spark:${cfg.sparkModel}`
      }
    }

    if (cfg.writer === "ollama") {
      const sparksResult = yield* Effect.result(sparkFor(cfg, sparkDigests))
      if (Result.isFailure(sparksResult)) {
        generationWarnings.push(`sparks: ${sparksResult.failure.message}`)
      } else {
        const sparkByKey = new Map(sparksResult.success.map((spark) => [spark.key, spark]))
        const ordered = sessions.map((session) => {
          const spark = sparkByKey.get(session.key)
          return (
            spark ?? {
              key: session.key,
              spark: clamp(`${session.title}. ${session.lastText}`, 140),
            }
          )
        })
        const tweetsResult = yield* Effect.result(writeWithOllama(cfg, ordered))
        if (process.env.TWEED_DEBUG) {
          ordered.forEach((spark, index) => {
            console.error(`[tweed] spark ${spark.key}: ${spark.spark}`)
            const tweet = Result.isSuccess(tweetsResult) ? tweetsResult.success[index] : ""
            console.error(`[tweed] tweet ${spark.key}: ${tweet || "(empty)"}`)
          })
        }
        if (Result.isFailure(tweetsResult)) {
          generationWarnings.push(`ollama: ${tweetsResult.failure.message}`)
        } else if (tweetsResult.success.length === sessions.length) {
          items = sessions.map((session, index) =>
            toItem(session, {
              key: session.key,
              text:
                tweetsResult.success[index] ||
                ordered[index]?.spark ||
                fallbackPost(session).text,
              quote: null,
            }, ordered[index]?.spark),
          )
          writerName = `ollama:${cfg.ollamaModel.split("/").pop() ?? cfg.ollamaModel}`
        } else {
          generationWarnings.push(
            `ollama: returned ${tweetsResult.success.length}/${sessions.length} tweets`,
          )
        }
      }
    }

    if (cfg.writer === "inkling" && items === undefined) {
      const hasTinkerKey =
        (process.env.TINKER_API_KEY ?? readSecrets(cfg).TINKER_API_KEY ?? "").length > 0
      if (!hasTinkerKey) {
        generationWarnings.push("inkling: TINKER_API_KEY not set in ~/.tweed/env")
      } else {
        const sparksResult = yield* Effect.result(sparkFor(cfg, sparkDigests))
        if (Result.isFailure(sparksResult)) {
          generationWarnings.push(`sparks: ${sparksResult.failure.message}`)
        } else {
          const sparkByKey = new Map(sparksResult.success.map((spark) => [spark.key, spark]))
          const ordered = sessions.map((session) => {
            const spark = sparkByKey.get(session.key)
            return (
              spark ?? {
                key: session.key,
                spark: clamp(`${session.title}. ${session.lastText}`, 140),
              }
            )
          })
          const tweetsResult = yield* Effect.result(writeWithInkling(cfg, ordered))
          if (Result.isFailure(tweetsResult)) {
            generationWarnings.push(`inkling: ${tweetsResult.failure.message}`)
          } else if (tweetsResult.success.length === sessions.length) {
            items = sessions.map((session, index) =>
              toItem(session, {
                key: session.key,
                text: tweetsResult.success[index] || fallbackPost(session).text,
                quote: null,
              }, ordered[index]?.spark),
            )
            writerName = "inkling-2-mini-tweet-v5"
          } else {
            generationWarnings.push(
              `inkling: returned ${tweetsResult.success.length}/${sessions.length} tweets`,
            )
          }
        }
      }
    }

    if (items === undefined) {
      const completion = yield* Effect.result(
        complete(cfg, {
          system: SYSTEM,
          user: JSON.stringify(digests),
          maxTokens: 6000,
          temperature: 0.85,
        }),
      )

      let posts: ReadonlyArray<GeneratedPost> = []
      if (Result.isFailure(completion)) {
        generationWarnings.push(`model: ${completion.failure.message}`)
      } else {
        try {
          posts = parsePosts(completion.success)
        } catch (cause) {
          generationWarnings.push(
            `model output: ${cause instanceof Error ? cause.message : String(cause)}`,
          )
        }
      }

      const byKey = new Map(posts.map((post) => [post.key, post]))
      items = sessions.map((session) => {
        const post = byKey.get(session.key) ?? fallbackPost(session)
        return toItem(session, post)
      })
    }

    return {
      version: 1 as const,
      generatedAt: Date.now(),
      model: writerName,
      itemCount: items.length,
      items,
      warnings: generationWarnings.length > 0 ? generationWarnings : undefined,
    }
  })
