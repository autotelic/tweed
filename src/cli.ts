#!/usr/bin/env bun
import { Console, Effect, Option } from "effect"
import { Command, Flag } from "effect/cli"
import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { configPath, feedPath, loadConfig, type TweedConfig } from "./config.ts"
import { collectSessions } from "./state/collect.ts"
import { generateFeed } from "./generate.ts"
import { readFeed, writeFeed } from "./feed.ts"
import { startServer } from "./server.ts"

const VERSION = "0.1.0"

const withOverrides = (
  cfg: TweedConfig,
  options: { port?: number | undefined; interval?: number | undefined },
): TweedConfig => ({
  ...cfg,
  ...(options.port === undefined ? {} : { port: options.port }),
  ...(options.interval === undefined ? {} : { intervalMinutes: options.interval }),
})

const portFlag = Flag.Int("port").pipe(
  Flag.withDescription("Bridge port (default from ~/.tweed/config.json)."),
  Flag.optional,
)
const intervalFlag = Flag.Int("interval").pipe(
  Flag.withDescription("Regeneration interval in minutes."),
  Flag.optional,
)

const serveCommand = Command.make(
  "serve",
  { port: portFlag, interval: intervalFlag },
  ({ port, interval }) =>
    Effect.gen(function* () {
      const cfg = withOverrides(loadConfig(), {
        port: Option.getOrUndefined(port),
        interval: Option.getOrUndefined(interval),
      })
      const bridge = yield* Effect.tryPromise(() => startServer(cfg))
      yield* Console.log(`[tweed] bridge  http://127.0.0.1:${bridge.server.port}`)
      yield* Console.log(`[tweed] feed    ${feedPath(cfg)}`)
      yield* Console.log(`[tweed] cadence ${cfg.intervalMinutes}m · ${cfg.model}`)
      // The Bun server holds the event loop; this Effect only lets the CLI
      // finish parsing while the process stays up.
      yield* Effect.never
    }),
).pipe(
  Command.withDescription("Run the local bridge and regenerate the feed on a cadence."),
  Command.withShortDescription("Run the bridge."),
)

const onceCommand = Command.make("once", {}, () =>
  Effect.gen(function* () {
    const cfg = loadConfig()
    const feed = yield* generateFeed(cfg)
    yield* writeFeed(cfg, feed)
    yield* Console.log(
      `[tweed] wrote ${feed.itemCount} posts to ${feedPath(cfg)} via ${feed.model}`,
    )
    for (const warning of feed.warnings ?? []) {
      yield* Console.error(`[tweed] warning: ${warning}`)
    }
  }),
).pipe(
  Command.withDescription("Generate one feed pass and write it to disk."),
  Command.withShortDescription("Generate once."),
)

const stateCommand = Command.make("state", {}, () =>
  Effect.gen(function* () {
    const cfg = loadConfig()
    const { sessions, warnings } = yield* collectSessions(cfg)
    yield* Console.log(
      JSON.stringify(
        {
          sessions: sessions.map((session) => ({
            key: session.key,
            source: session.source,
            state: session.state,
            title: session.title,
            directory: session.directory,
            model: session.model,
            updatedAt: session.updatedAt,
            lastTool: session.lastTool,
            excerpt: session.lastText.slice(0, 240),
          })),
          warnings,
        },
        null,
        2,
      ),
    )
  }),
).pipe(
  Command.withDescription("Print the sessions the next generation would see."),
  Command.withShortDescription("Inspect sessions."),
)

const feedCommand = Command.make("feed", {}, () =>
  Effect.gen(function* () {
    const cfg = loadConfig()
    const feed = yield* readFeed(cfg)
    yield* Console.log(JSON.stringify(feed ?? { items: [] }, null, 2))
  }),
).pipe(
  Command.withDescription("Print the currently stored feed."),
  Command.withShortDescription("Print feed."),
)

const configCommand = Command.make("config", {}, () =>
  Effect.gen(function* () {
    const cfg = loadConfig()
    yield* Console.log(configPath(cfg))
    yield* Console.log(JSON.stringify(cfg, null, 2))
  }),
).pipe(
  Command.withDescription("Print the resolved config and its path."),
  Command.withShortDescription("Print config."),
)

const cli = Command.make("tweed").pipe(
  Command.withDescription(
    "Your local pi and opencode sessions, rewritten as a Twitter feed and injected into x.com.",
  ),
  Command.withSubcommands([serveCommand, onceCommand, stateCommand, feedCommand, configCommand]),
)

const program = Command.run(cli, { version: VERSION }).pipe(Effect.provide(NodeServices.layer))

NodeRuntime.runMain(program, { disableErrorReporting: true })
