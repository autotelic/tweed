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
  if (request.action === "open") throw new ActionError("open does not take text")
  if (request.action === "inspect" || request.action === "hold") {
    throw new ActionError(`${request.action} is handled in the feed`)
  }
  return PROMPTS[request.action]
}

const findItem = (feed: Feed, itemId: string): FeedItem => {
  const item = feed.items.find((candidate) => candidate.id === itemId)
  if (item === undefined) throw new ActionError(`unknown feed item: ${itemId}`)
  return item
}

interface HerdrRun {
  code: number
  stdout: string
  stderr: string
  json?: {
    result?: any
    error?: { code?: string; message?: string }
  }
}

const runHerdr = async (cfg: TweedConfig, args: ReadonlyArray<string>): Promise<HerdrRun> => {
  const proc = Bun.spawn([cfg.herdrBin, ...args], { stdout: "pipe", stderr: "pipe" })
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  let json: HerdrRun["json"]
  try {
    json = JSON.parse(stdout) as HerdrRun["json"]
  } catch {
    json = undefined
  }
  return { code, stdout, stderr, json }
}

/** Bring the Herdr window to the front after focusing a tab. */
const activateHerdr = async (): Promise<void> => {
  try {
    const proc = Bun.spawn(["osascript", "-e", 'tell application "Herdr" to activate'], {
      stdout: "ignore",
      stderr: "ignore",
    })
    await proc.exited
  } catch {
    // Best effort: the tab is still focused in the server if activation fails.
  }
}

/** Match a session to its live herdr pane, or open a new tab for it. */
const openInHerdr = (
  cfg: TweedConfig,
  item: FeedItem,
): Effect.Effect<ActionResult, ActionError> =>
  Effect.tryPromise({
    try: async () => {
      if (!existsSync(cfg.herdrBin)) {
        throw new ActionError(`herdr is not installed at ${cfg.herdrBin}`)
      }
      const id =
        item.source === "pi"
          ? (item.sessionKey.split(":").pop() ?? item.sessionId)
          : item.sessionId

      const snapshot = await runHerdr(cfg, ["api", "snapshot"])
      if (snapshot.code !== 0 || snapshot.json?.error) {
        throw new ActionError(
          snapshot.json?.error?.message ??
            "herdr is not running; start it with `herdr` and try again",
        )
      }
      const panes: ReadonlyArray<any> =
        snapshot.json?.result?.snapshot?.panes ?? []
      const match = panes.find((pane) => {
        const value = String(pane.agent_session?.value ?? "")
        if (value.length > 0 && (value.includes(id) || value.includes(item.sessionId))) {
          return true
        }
        const cwd = pane.foreground_cwd ?? pane.cwd
        const agent = pane.agent_session?.agent ?? ""
        const source = String(pane.agent_session?.source ?? "")
        return cwd === item.directory && (agent === item.source || source.includes(item.source))
      })

      if (match?.tab_id) {
        const focused = await runHerdr(cfg, ["tab", "focus", match.tab_id])
        if (focused.code !== 0) {
          throw new ActionError(focused.stderr.trim() || "could not focus the herdr tab")
        }
        await activateHerdr()
        return { ok: true, message: `focused herdr ${match.tab_id}` }
      }

      const created = await runHerdr(cfg, [
        "tab",
        "create",
        "--cwd",
        item.directory ?? process.cwd(),
        "--label",
        `${item.source} ${id}`,
        "--focus",
      ])
      const paneId = created.json?.result?.root_pane?.pane_id
      if (!paneId) {
        throw new ActionError(created.stderr.trim() || "herdr did not return a new pane")
      }
      const agentName = `${item.source}-${id}`
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "-")
        .slice(0, 32)
      const command =
        item.source === "pi"
          ? ["--session", id]
          : ["--session", item.sessionId]
      // A brand-new tab's shell takes a moment to become an available pane.
      // Retry agent start briefly instead of failing on the first busy reply.
      const startArgs = [
        "agent",
        "start",
        agentName,
        "--kind",
        item.source,
        "--pane",
        paneId,
        "--timeout",
        "15000",
        "--",
        ...command,
      ]
      let started = await runHerdr(cfg, startArgs)
      const deadline = Date.now() + 15000
      const busy = (run: HerdrRun): boolean =>
        /not an available shell|agent_pane_busy|not an interactive shell|not ready/i.test(
          `${run.stderr} ${run.stdout} ${JSON.stringify(run.json?.error ?? "")}`,
        )
      while (
        (started.code !== 0 || started.json?.error !== undefined) &&
        busy(started) &&
        Date.now() < deadline
      ) {
        await new Promise((resolve) => setTimeout(resolve, 350))
        started = await runHerdr(cfg, startArgs)
      }
      if (started.code !== 0 || started.json?.error !== undefined) {
        throw new ActionError(
          started.json?.error?.message ??
            (started.stderr.trim() || "could not start the session in herdr"),
        )
      }
      await activateHerdr()
      return { ok: true, message: `opened ${item.source} in a new herdr tab` }
    },
    catch: (cause) =>
      cause instanceof ActionError
        ? cause
        : new ActionError(cause instanceof Error ? cause.message : String(cause)),
  })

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
        if (request.action === "open") {
          return yield* openInHerdr(cfg, item)
        }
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
