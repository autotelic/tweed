import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import type { TweedConfig } from "./config.ts"

const MODELS_STORE = join(homedir(), ".pi", "agent", "models-store.json")

interface ProviderModel {
  id?: string
  baseUrl?: string
  api?: string
}

interface ProviderEntry {
  models?: ReadonlyArray<ProviderModel>
}

/** Resolve the OpenAI-compatible base URL from pi's cached model catalog. */
export const baseUrlFor = (provider: string): string | undefined => {
  try {
    const store = JSON.parse(readFileSync(MODELS_STORE, "utf8")) as Record<
      string,
      ProviderEntry
    >
    return store[provider]?.models?.[0]?.baseUrl
  } catch {
    return undefined
  }
}

const readApiKey = async (cfg: TweedConfig): Promise<string | undefined> => {
  const envKey =
    process.env.TWEED_API_KEY ??
    (cfg.provider === "opencode-go" ? process.env.OPENCODE_API_KEY : undefined) ??
    process.env.OPENAI_API_KEY
  if (envKey !== undefined && envKey.length > 0) return envKey

  try {
    const proc = Bun.spawn(
      ["pi", "auth", "print-api-key", "--provider", cfg.provider],
      { stdout: "pipe", stderr: "ignore" },
    )
    const text = (await new Response(proc.stdout).text()).trim()
    await proc.exited
    return text.length > 0 && !text.includes(" ") ? text : undefined
  } catch {
    return undefined
  }
}

export interface CompletionRequest {
  system: string
  user: string
  maxTokens: number
  temperature: number
}

export class LlmError extends Error {
  readonly _tag = "LlmError"
  constructor(message: string) {
    super(message)
    this.name = "LlmError"
  }
}

/**
 * One completion through the provider's OpenAI-compatible endpoint.
 *
 * The opencode-go gateway requires `x-opencode-session` for routing; it is a
 * per-request label, not a credential, so a fresh one per generation is fine.
 */
export const complete = (
  cfg: TweedConfig,
  request: CompletionRequest,
): Effect.Effect<string, LlmError> =>
  Effect.gen(function* () {
    const baseUrl = baseUrlFor(cfg.provider)
    if (baseUrl === undefined) {
      return yield* Effect.fail(
        new LlmError(`no base URL for provider "${cfg.provider}" in ${MODELS_STORE}`),
      )
    }
    const apiKey = yield* Effect.tryPromise({
      try: () => readApiKey(cfg),
      catch: (cause) => new LlmError(String(cause)),
    })
    if (apiKey === undefined) {
      return yield* Effect.fail(new LlmError(`no API key for provider "${cfg.provider}"`))
    }

    const body = {
      model: cfg.model,
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: request.user },
      ],
      max_tokens: request.maxTokens,
      temperature: request.temperature,
    }

    const text = yield* Effect.tryPromise({
      try: async () => {
        const response = await fetch(new URL("chat/completions", baseUrl + "/"), {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "x-opencode-session": `tweed-${Date.now()}`,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(120_000),
        })
        const raw = await response.text()
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${raw.slice(0, 300)}`)
        }
        const parsed = JSON.parse(raw) as {
          choices?: ReadonlyArray<{ message?: { content?: string } }>
        }
        const content = parsed.choices?.[0]?.message?.content ?? ""
        if (content.trim().length === 0) {
          throw new Error("model returned empty content")
        }
        return content
      },
      catch: (cause) => new LlmError(cause instanceof Error ? cause.message : String(cause)),
    })

    return text
  })

export const hasPiAuth = (): boolean => existsSync(join(homedir(), ".pi", "agent", "auth.json"))
