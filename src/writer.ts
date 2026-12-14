import { join } from "node:path"
import { Effect, Result } from "effect"
import { readSecrets, type TweedConfig } from "./config.ts"
import { complete, LlmError } from "./llm.ts"
import type { RecentTurn } from "./schema.ts"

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

export interface SparkDigest {
  key: string
  source: string
  project: string
  state: string
  lastTool?: string
  excerpt: string
  recent?: ReadonlyArray<RecentTurn>
}

const SPARK_SYSTEM = `You write sparks for a tweet writer. A spark is 8-18 words. The voice is the OpenCode/Anomaly team on X: lowercase, dry, specific, a little unhinged, never marketing.

Each input session has an "excerpt": the latest assistant message. Base the spark ONLY on the excerpt, plus the state and tool. Ignore the session's initial request, title, URLs, setup text, and anything that happened before the excerpt. Put the joke or angle in the spark itself; the writer will only reword it. Include the one specific detail that makes it funny. No generic summaries. No hashtags or emoji.

Examples of the voice:
so many elaborate factories, so few good products
i never understood hackathons like isn't that just what you do every day
i'm the only one at anomaly that doesn't use blood
the balls have spoken
lock pid was stale, daemon dead for 16 hours. that's not a problem, that's a symptom

Return strict JSON with no markdown:
{"sparks":[{"key":"...","spark":"..."}]}`

const CODE_LIKE =
  /```|`|\b(?:select|alter|insert|update|delete|create|drop)\s+\w+|\)\;|\{\s*"|\b(?:const|let|var|function|import|export)\s+|~\/|::|=>|\b(?:imported from|is undefined|undefined|boolean)\b|(?:~\/|\/Users\/|\/tmp\/|\/private\/)|\b[\w.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|json|md|py|rs|go|toml|ya?ml|sql|sh)\b|\b(?:github|linear|slack):[a-z]+:|\b[A-Za-z0-9_-]{24,}\b/i;

const STOP = new Set([
  "the", "and", "that", "this", "with", "from", "have", "has", "had", "were", "was",
  "will", "would", "could", "should", "then", "than", "there", "their", "them", "they",
  "into", "over", "under", "about", "after", "before", "because", "while", "where",
  "which", "what", "when", "your", "yours", "here", "just", "only", "also", "very",
  "really", "still", "even", "more", "most", "some", "such", "like", "make", "made",
]);

const contentTerms = (text: string): Set<string> =>
  new Set(
    (text.toLowerCase().match(/[a-z0-9_]{4,}/g) ?? []).filter((word) => !STOP.has(word)),
  );

/** A post must reuse the session's real nouns/numbers, not invent metaphors. */
const grounded = (post: string, source: string): boolean => {
  const sourceTerms = contentTerms(source);
  const postTerms = contentTerms(post);
  let hits = 0;
  for (const term of postTerms) if (sourceTerms.has(term)) hits += 1;
  if (hits >= 2) return true;
  const numbers = post.match(/\d[\w.%]*/g) ?? [];
  return numbers.some((value) => source.includes(value));
};

const JARGON =
  /\b(?:architecture|implementation|configuration|environment|resource|primitives?|isolation|concurrent|workstream|provider|plane|layer|invariant|semantics|abstraction|separation)\b/gi;

const sparkIsUsable = (text: string, source = ""): boolean => {
  if (text.length < 20) return false;
  if (CODE_LIKE.test(text)) return false;
  if (/https?:\/\//.test(text)) return false;
  if (/#{1,6}\s|\*\*/.test(text)) return false;
  if (/[=:+]$/.test(text)) return false;
  if (/\b(?:on|in|with|to|of|for|and|but|or|the|a|an|is|was)$/i.test(text)) return false;
  if (/^[a-z_]+(?:_[a-z_]+)+$/i.test(text)) return false;
  if ((text.match(JARGON)?.length ?? 0) >= 2 && !/\d/.test(text)) return false;
  const sentences = text.split(/[.!?]+/).filter((part) => part.trim().length > 0).length;
  if (sentences > 3) return false;
  if (source.length > 0 && !grounded(text, source)) return false;
  return true;
};

const stripNoise = (raw: string): string =>
  raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/\*\*|__/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^(?:what i (?:found|changed|did)|summary|short version|tl;?dr)\s*[:—–-]?\s*/gim, "")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\b\d{4}-\d{2}-\d{2}T[\d:.]+Z?\b/g, " ")
    .replace(/\b(?:github|linear|slack):\S+/gi, " ")
    .replace(/(?:~\/|\/Users\/|\/private\/|\/tmp\/)\S+/g, " ")
    .replace(/\b[\w.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|json|md|py|rs|go|toml|ya?ml|sql|sh)\b/g, " ")
    .replace(/\(\s*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const beatScore = (part: string): number => {
  let score = 0;
  score += 2 * (part.match(/\b\d[\w.%]*/g)?.length ?? 0);
  score += 2 * (part.match(/\b[A-Z][A-Za-z0-9_]{2,}\b/g)?.length ?? 0);
  score += 3 * (part.match(/\b(?:not|but|instead|only|never|still|yet|except|wrong|actually|careful|mistake)\b/gi)?.length ?? 0);
  score += 2 * (part.match(/\b(?:broke|broken|fail|failed|dead|kill|clobber|danger|secret|token|leak|crash|blocked|stuck|panic|exposed)\b/gi)?.length ?? 0);
  if (part.length >= 40 && part.length <= 160) score += 2;
  score -= 3 * (part.match(JARGON)?.length ?? 0);
  return score;
};

/** Pick the most post-worthy true sentence when the model output is unusable. */
export const bestBeat = (raw: string): string => {
  const parts = stripNoise(raw)
    .split(/(?<=[.!?])\s+|\s+[—–]\s+|\s*;\s*/)
    .map((part) => part.replace(/^[\s\-•*:]+|[\s\-•*:]+$/g, "").trim())
    .filter(
      (part) =>
        part.length >= 20 &&
        part.length <= 220 &&
        !CODE_LIKE.test(part) &&
        !/\|/.test(part) &&
        !/^\s*[-*•]\s/.test(part),
    );
  let best = "";
  let bestScore = -Infinity;
  for (const part of parts) {
    const score = beatScore(part);
    if (score > bestScore) {
      bestScore = score;
      best = part;
    }
  }
  return best;
};

const cleanSpark = (raw: string): string => {
  let text = raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*|__/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^["“]|["”]$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  text = text.replace(/^(?:the\s+)?spark\s*:\s*/i, "").trim();
  text = text.replace(/^(?:what i (?:found|changed|did)|summary|short version|tl;?dr)\s*[:—–-]?\s*/i, "").trim();
  if (text.length > 220) {
    const cut = text.slice(0, 220);
    const lastPunct = Math.max(
      cut.lastIndexOf("."),
      cut.lastIndexOf(","),
      cut.lastIndexOf(";"),
      cut.lastIndexOf(":"),
    );
    text = lastPunct > 120 ? cut.slice(0, lastPunct).trim() : cut;
  }
  return text;
};

/** Validate a model-written post against the beat it is supposed to be about. */
export const postIsUsable = (text: string, source: string): boolean => {
  const cleaned = cleanSpark(text);
  if (cleaned.length === 0 || cleaned.length > 220) return false;
  if (cleaned.split("\n").length > 4) return false;
  return sparkIsUsable(cleaned, source);
};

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
    .map((row) => ({ key: row.key, spark: cleanSpark(row.spark) }))
    .filter((row) => row.spark.length > 0)
}

export const makeSparks = (
  cfg: TweedConfig,
  digests: ReadonlyArray<SparkDigest>,
): Effect.Effect<ReadonlyArray<Spark>, LlmError> => {
  const attempt = (maxTokens: number) =>
    complete(cfg, {
      system: SPARK_SYSTEM,
      user: JSON.stringify(digests),
      maxTokens,
      temperature: 0.95,
    }).pipe(
      Effect.flatMap((raw) =>
        Effect.try({
          try: () => parseSparks(raw),
          catch: (cause) =>
            new LlmError(cause instanceof Error ? cause.message : String(cause)),
        }),
      ),
    )
  return Effect.gen(function* () {
    const first = yield* Effect.result(attempt(3000))
    if (Result.isSuccess(first)) return first.success
    // The reasoning model occasionally spends the whole budget before emitting
    // content. One longer retry is cheaper than dropping to the fallback.
    return yield* attempt(6000)
  })
}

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

const SPARK_LOCAL_SYSTEM = `You edit one true detail from a coding session into a post for a timeline read by people who build coding agents. Voice: the OpenCode/Anomaly team on X. Lowercase, dry, specific, a little unhinged, never marketing.

You are given ONE true sentence from the session. Keep its exact nouns, numbers, and names. Do not add facts, do not explain the architecture, do not invent metaphors. Compress it to one or two sentences under 200 characters. No markdown, headings, labels, or preamble. No code, SQL, file paths, commands, URLs, hashtags, emoji, or explanation. Reply with the post only.

Examples:
detail: I temporarily swapped each PATH name for a pass-through shim that logs pid, parent, argv, then execs the real binary
post: swapped every PATH name for a shim that logs pid, parent, argv. proved with observation, not inference.

detail: the cut is 126 uncommitted files, 95 modified, 8 deleted, 31 untracked
post: the entire cut is 126 uncommitted files. 95 modified, 8 deleted, 31 untracked. we're fine.

detail: TEST_FILE is declared 29 times across the repo
post: TEST_FILE is declared 29 times. the rule was wrong, not the code.

detail: grep found the token on line 2 of needle.txt
post: grep found it on line 2. the token is TOKEN_BLOOD_42. not subtle.`

export const writeSparksWithOllama = (
  cfg: TweedConfig,
  digests: ReadonlyArray<SparkDigest>,
): Effect.Effect<ReadonlyArray<Spark>, WriterError> =>
  Effect.tryPromise({
    try: async () => {
      const ask = async (prompt: string, system: string): Promise<string> => {
        const response = await fetch(`${cfg.ollamaBaseUrl.replace(/\/$/, "")}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: cfg.sparkModel,
            stream: false,
            think: false,
            messages: [
              { role: "system", content: system },
              { role: "user", content: prompt },
            ],
            options: { temperature: 0.75, top_p: 0.9, num_predict: 100 },
          }),
          signal: AbortSignal.timeout(cfg.ollamaTimeoutMs),
        })
        const raw = await response.text()
        if (!response.ok) {
          throw new WriterError(`spark ollama ${response.status}: ${raw.slice(0, 300)}`)
        }
        let parsed: { message?: { content?: string }; error?: string }
        try {
          parsed = JSON.parse(raw) as typeof parsed
        } catch {
          throw new WriterError(`spark ollama returned no JSON: ${raw.slice(0, 300)}`)
        }
        if (typeof parsed.error === "string") throw new WriterError(parsed.error)
        return parsed.message?.content ?? ""
      }

      const sparks: Spark[] = []
      for (const digest of digests) {
      const prose = (digest.recent ?? [])
        .filter((turn) => turn.role !== "tool")
        .map((turn) => `${turn.role}: ${turn.text}`)
        .join("\n")
        const source = `${prose}\n${digest.excerpt}`
        const beat = bestBeat(source)
        if (!beat) {
          sparks.push({ key: digest.key, spark: digest.project })
          continue
        }
        const prompt = [`True detail: ${beat}`, "", "Write the post."].join("\n")
        let cleaned = cleanSpark(await ask(prompt, SPARK_LOCAL_SYSTEM))
        if (!sparkIsUsable(cleaned, beat)) {
          cleaned = cleanSpark(
            await ask(
              `${prompt}\n\nYour previous answer was not usable: it added words or explained the architecture. Rewrite the same true detail in one or two sentences. Keep its exact nouns and numbers. Add no facts.`,
              SPARK_LOCAL_SYSTEM,
            ),
          )
        }
        sparks.push({
          key: digest.key,
          spark: (sparkIsUsable(cleaned, beat) ? cleaned : beat) || digest.project,
        })
      }
      return sparks
    },
    catch: (cause) => new WriterError(cause instanceof Error ? cause.message : String(cause)),
  })

const OLLAMA_SYSTEM = `Rewrite the note as one tweet. Follow the examples exactly in shape: one or two short sentences, no explanation, no new facts, lowercase, keep the specific detail. Under 200 characters. Reply with the tweet only.

note: client.wide: all scope, two of thirteen projects, test says the name out loud like a perp walk
tweet: client.wide is all scope and only two of the thirteen projects. i can't even get the name out without a perp walk.

note: lock pid 24024, daemon dead 16 hours, worker path never existed. no poller.
tweet: lock pid 24024, daemon dead 16 hours, worker path never existed. no poller. that's not a bug, that's a tuesday.

note: jq returned 2, du returned 24K, awk returned a b. proof by boring output.
tweet: jq says 2, du says 24K, awk splits two lines into a and b. proof by boring output.

note: grep found it on line 2: the token is TOKEN_BLOOD_42. not subtle.
tweet: grep found it on line 2: the token is TOKEN_BLOOD_42. not subtle.`

const cleanTweet = (raw: string): string => {
  let text = raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  text = text.replace(/^["“]|["”]$/g, "").trim();
  if (text.length === 0) return "";
  const words = text.toLowerCase().split(/\s+/);
  if (words.length > 6 && new Set(words).size / words.length < 0.55) return "";
  if (text.length > 230) return "";
  const sentences = text.split(/[.!?]+/).filter((part) => part.trim().length > 0).length;
  if (sentences > 2 && text.length > 160) return "";
  return text;
};

const keyTerms = (text: string): ReadonlyArray<string> =>
  [...new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((word) => word.length >= 4),
  )];

const faithful = (spark: string, tweet: string): boolean => {
  const terms = keyTerms(spark);
  if (terms.length < 2) return true;
  const lower = tweet.toLowerCase();
  const hits = terms.filter((term) => lower.includes(term)).length;
  return hits / terms.length >= 0.25;
};

/**
 * The local writer is the default: a 7B Qwen tweet LoRA served by Ollama.
 * It is deliberately faithful to the spark, so the spark carries the angle.
 */
export const writeWithOllama = (
  cfg: TweedConfig,
  sparks: ReadonlyArray<Spark>,
): Effect.Effect<ReadonlyArray<string>, WriterError> =>
  Effect.tryPromise({
    try: async () => {
      const tweets: string[] = []
      for (const spark of sparks) {
        const response = await fetch(`${cfg.ollamaBaseUrl.replace(/\/$/, "")}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: cfg.ollamaModel,
            stream: false,
            messages: [
              { role: "system", content: OLLAMA_SYSTEM },
              { role: "user", content: spark.spark },
            ],
            options: {
              temperature: 0.4,
              top_p: 0.9,
              num_predict: 80,
              stop: ["\n\n"],
            },
          }),
          signal: AbortSignal.timeout(cfg.ollamaTimeoutMs),
        })
        const raw = await response.text()
        if (!response.ok) {
          throw new WriterError(`ollama ${response.status}: ${raw.slice(0, 300)}`)
        }
        let parsed: { message?: { content?: string }; error?: string }
        try {
          parsed = JSON.parse(raw) as typeof parsed
        } catch {
          throw new WriterError(`ollama returned no JSON: ${raw.slice(0, 300)}`)
        }
        if (typeof parsed.error === "string") throw new WriterError(parsed.error)
        const cleaned = cleanTweet(parsed.message?.content ?? "")
        tweets.push(cleaned && faithful(spark.spark, cleaned) ? cleaned : "")
      }
      return tweets
    },
    catch: (cause) => new WriterError(cause instanceof Error ? cause.message : String(cause)),
  })
