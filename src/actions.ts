import { existsSync } from "node:fs"
import { Effect, Result } from "effect"
import type { TweedConfig } from "./config.ts"
import type { ActionRequest, Feed, FeedItem } from "./schema.ts"

export interface ActionResult {
  ok: boolean
  message: string
}

export class ActionError {
  readonly _tag = "ActionError"
  constructor(readonly message: string) {}
}

const PROMPTS = {
  continue:
    "Continue from where you left off. Pick the next concrete step; do not restate the plan.",
  approve: "Approved. Proceed with the current plan.",
  fork: "Fork from here and continue independently.",
} as const

const textFor = (request: ActionRequest): string => {
  if (request.action === "prompt") {
    const text = request.text?.trim() ?? ""
    if (text.length === 0) throw new ActionError("a prompt needs text")
    if (text.length > 4000) throw new ActionError("prompt is too long (4000 chars max)")
    return text
  }
  return PROMPTS[request.action]
}

const findItem = (feed: Feed, itemId: string): FeedItem => {
  const item = feed.items.find((candidate) => candidate.id === itemId)
  if (item === undefined) throw new ActionError(`unknown feed item: ${itemId}`)
  return item
}

/** pi-intercom is the only surface that can wake a live pi turn. */
const interact = (
  cfg: TweedConfig,
  item: FeedItem,
  text: string,
): Effect.Effect<ActionResult, ActionError> =>
  Effect.gen(function* () {
    if (!existsSync(cfg.piIntercomCli)) {
      return yield* Effect.fail(new ActionError("pi-intercom is not installed"))
    }
    const outcome = yield* Effect.tryPromise({
      try: async () => {
        const proc = Bun.spawn(
          ["node", cfg.piIntercomCli, "send", "--to", item.sessionId, "--text", text],
          { stdout: "pipe", stderr: "pipe" },
        )
        const [stdout, stderr] = await Promise.all([
          new Response(proc.stdout).text(),
          new Response(proc.stderr).text(),
        ])
        const code = await proc.exited
        return { code, stdout, stderr }
      },
      catch: (cause) => new ActionError(cause instanceof Error ? cause.message : String(cause)),
    })
    if (outcome.code !== 0) {
      return yield* Effect.fail(
        new ActionError(outcome.stderr.trim() || `pi-intercom exited ${outcome.code}`),
      )
    }
    // The intercom CLI exits 0 even when delivery fails, and prints the reason
    // on stdout; treat that as the failure it is.
    const output = `${outcome.stdout}\n${outcome.stderr}`
    if (/delivery failed|session not found/i.test(output)) {
      return yield* Effect.fail(new ActionError(output.trim()))
    }
    return { ok: true, message: `sent to ${item.author.handle}` }
  })

/**
 * opencode has a real headless resume path. `run --session` attaches a client
 * to the stored session; the turn runs on the background service, so this can
 * return as soon as the process is spawned.
 */
const runOpencode = (
  cfg: TweedConfig,
  item: FeedItem,
  text: string,
  fork: boolean,
): Effect.Effect<ActionResult, ActionError> =>
  Effect.gen(function* () {
    const cwd = item.directory ?? process.cwd()
    if (!existsSync(cwd)) {
      return yield* Effect.fail(new ActionError(`session directory is gone: ${cwd}`))
    }
    const args = [cfg.opencodeBin, "run", "--session", item.sessionId]
    if (fork) args.push("--fork")
    args.push(text)

    yield* Effect.try({
      try: () => {
        const proc = Bun.spawn(args, {
          cwd,
          stdout: "ignore",
          stderr: "ignore",
          env: { ...process.env },
        })
        proc.unref()
      },
      catch: (cause) => new ActionError(cause instanceof Error ? cause.message : String(cause)),
    })
    return {
      ok: true,
      message: fork ? `forked ${item.author.handle}` : `sent to ${item.author.handle}`,
    }
  })

export const performAction = (
  cfg: TweedConfig,
  feed: Feed,
  request: ActionRequest,
): Effect.Effect<ActionResult> =>
  Effect.gen(function* () {
    const outcome = yield* Effect.result(
      Effect.gen(function* () {
        const item = yield* Effect.try({
          try: () => findItem(feed, request.itemId),
          catch: (cause) =>
            cause instanceof ActionError ? cause : new ActionError(String(cause)),
        })
        const text = yield* Effect.try({
          try: () => textFor(request),
          catch: (cause) =>
            cause instanceof ActionError ? cause : new ActionError(String(cause)),
        })

        if (item.source === "pi") {
          if (request.action === "fork") {
            const cwd = item.directory ?? process.cwd()
            yield* Effect.try({
              try: () => {
                const proc = Bun.spawn(
                  ["pi", "--fork", item.sessionId, "--print", text],
                  { cwd, stdout: "ignore", stderr: "ignore", env: { ...process.env } },
                )
                proc.unref()
              },
              catch: (cause) =>
                new ActionError(cause instanceof Error ? cause.message : String(cause)),
            })
            return { ok: true, message: `forked ${item.author.handle}` }
          }
          return yield* interact(cfg, item, text)
        }

        return yield* runOpencode(cfg, item, text, request.action === "fork")
      }),
    )
    return Result.isSuccess(outcome)
      ? outcome.success
      : {
          ok: false,
          message:
            outcome.failure instanceof ActionError
              ? outcome.failure.message
              : String(outcome.failure),
        }
  })
