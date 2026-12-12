import { join } from "node:path"
import { Effect } from "effect"
import { readSecrets, type TweedConfig } from "./config.ts"
import { complete, LlmError } from "./llm.ts"
import type { SessionDigest } from "./schema.ts"

export interface Spark {
  key: string
  spark: string
}

export class WriterError extends Error {
  readonly _tag = "WriterError"
  constructor(message: string) {
    super(message)
    this.name = "WriterError"
  }
}

const SPARK_SYSTEM = `You compress a coding-agent session into a single "spark" for a tweet writer.

A spark is 8-18 words. It names the one concrete thing the agent just did, found, decided, or is blocked on. Keep exact file names, commands, numbers, and error text when they carry the point. No preamble, no hashtags, no emoji, no generic summaries, no invented facts.

Return strict JSON with no markdown:
{"sparks":[{"key":"...","spark":"..."}]}`

const parseSparks = (raw: string): ReadonlyArray<Spark> => {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/, "")
    .trim()
  const start = cleaned.indexOf("{")
  const end = cleaned.lastIndexOf("}")
  if (start < 0 || end <= start) throw new Error("no JSON object in spark output")
  const parsed = JSON.parse(cleaned.slice(start, end + 1)) as {
    sparks?: ReadonlyArray<{ key?: unknown; spark?: unknown }>
  }
  if (!Array.isArray(parsed.sparks)) throw new Error("spark output has no sparks array")
  return parsed.sparks
    .filter(
      (row): row is { key: string; spark: string } =>
        typeof row.key === "string" &&
        typeof row.spark === "string" &&
        row.spark.trim().length > 0,
    )
    .map((row) => ({ key: row.key, spark: row.spark.trim() }))
}

export const makeSparks = (
  cfg: TweedConfig,
  digests: ReadonlyArray<SessionDigest>,
): Effect.Effect<ReadonlyArray<Spark>, LlmError> =>
  Effect.gen(function* () {
    const raw = yield* complete(cfg, {
      system: SPARK_SYSTEM,
      user: JSON.stringify(digests),
      maxTokens: 2500,
      temperature: 0.45,
    })
    try {
      return parseSparks(raw)
    } catch (cause) {
      return yield* Effect.fail(
        new LlmError(cause instanceof Error ? cause.message : String(cause)),
      )
    }
  })

const writerScript = join(import.meta.dir, "..", "writer", "inkling_writer.py")

/**
 * One Python process for the whole batch: the Tinker client and tokenizer are
 * expensive to build, and a failed batch degrades to the model fallback in
 * `generateFeed`.
 */
export const writeWithInkling = (
  cfg: TweedConfig,
  sparks: ReadonlyArray<Spark>,
): Effect.Effect<ReadonlyArray<string>, WriterError> =>
  Effect.tryPromise({
    try: async () => {
      if (sparks.length === 0) return []
      const env = { ...process.env, ...readSecrets(cfg) }
      const proc = Bun.spawn([cfg.pythonBin, writerScript], {
        stdin: "pipe",
        stdout: "pipe",
        stderr: "pipe",
        env,
      })
      proc.stdin.write(JSON.stringify({ prompts: sparks.map((s) => s.spark) }))
      await proc.stdin.end()

      const timer = setTimeout(() => {
        try {
          proc.kill()
        } catch {
          // already gone
        }
      }, cfg.inklingTimeoutMs)

      const [stdout, stderr, code] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]).finally(() => clearTimeout(timer))

      let parsed: { tweets?: unknown; error?: string; errors?: ReadonlyArray<string> }
      try {
        parsed = JSON.parse(stdout) as typeof parsed
      } catch {
        throw new WriterError(
          `writer returned no JSON (exit ${code}): ${(stderr || stdout).slice(0, 300)}`,
        )
      }
      if (typeof parsed.error === "string") throw new WriterError(parsed.error)
      if (!Array.isArray(parsed.tweets)) throw new WriterError("writer returned no tweets array")
      const tweets = parsed.tweets.map((tweet) => (typeof tweet === "string" ? tweet.trim() : ""))
      if (tweets.every((tweet) => tweet.length === 0)) {
        const detail = parsed.errors?.slice(0, 2).join("; ") || stderr.slice(0, 300)
        throw new WriterError(detail || "writer produced only empty tweets")
      }
      return tweets
    },
    catch: (cause) => new WriterError(cause instanceof Error ? cause.message : String(cause)),
  })
