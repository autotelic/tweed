import { homedir } from "node:os"
import { join } from "node:path"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { Effect } from "effect"

export interface TweedConfig {
  /** Port for the local bridge. Bound to 127.0.0.1 only. */
  port: number
  /** How often `tweed serve` regenerates the feed. */
  intervalMinutes: number
  /** Cheap model used to write the posts. */
  model: string
  /** Provider whose credentials are read through `pi auth`. */
  provider: string
  /** Only surface sessions touched within this window. */
  lookbackHours: number
  /** Cap on sessions fed to the model per pass. */
  maxSessions: number
  /** Directories whose sessions should never be tweeted. */
  excludeDirectories: ReadonlyArray<string>
  /** Where state lives. */
  home: string
  piIntercomCli: string
  piSessionsDir: string
  opencodeDb: string
  opencodeBin: string
}

const home = process.env.TWEED_HOME ?? join(homedir(), ".tweed")

export const DEFAULT_CONFIG: TweedConfig = {
  port: 4747,
  intervalMinutes: 15,
  model: "deepseek-v4.1-flash",
  provider: "opencode-go",
  lookbackHours: 48,
  maxSessions: 10,
  excludeDirectories: [join(homedir(), "autotelic", "tweed")],
  home,
  piIntercomCli: join(
    homedir(),
    ".pi",
    "agent",
    "npm",
    "node_modules",
    "pi-intercom",
    "cli.mjs",
  ),
  piSessionsDir: join(homedir(), ".pi", "agent", "sessions"),
  opencodeDb: join(homedir(), ".local", "share", "opencode", "opencode.db"),
  opencodeBin: "opencode",
}

/** The hand-editable subset. Derived paths stay out of the file. */
const HAND_EDITED: ReadonlyArray<keyof TweedConfig> = [
  "port",
  "intervalMinutes",
  "model",
  "provider",
  "lookbackHours",
  "maxSessions",
  "excludeDirectories",
]

export const configPath = (cfg: TweedConfig = DEFAULT_CONFIG): string =>
  join(cfg.home, "config.json")

export const feedPath = (cfg: TweedConfig = DEFAULT_CONFIG): string =>
  join(cfg.home, "feed.json")

export const logPath = (cfg: TweedConfig = DEFAULT_CONFIG, name = "bridge"): string =>
  join(cfg.home, "logs", `${name}.log`)

/**
 * Config is a preference, not a contract. A missing or malformed file yields
 * the defaults; a partial file merges field by field.
 */
export const loadConfig = (): TweedConfig => {
  mkdirSync(home, { recursive: true })
  mkdirSync(join(home, "logs"), { recursive: true })

  const path = configPath()
  if (!existsSync(path)) {
    const seed: Record<string, unknown> = {}
    for (const key of HAND_EDITED) seed[key] = DEFAULT_CONFIG[key]
    writeFileSync(path, JSON.stringify(seed, null, 2) + "\n")
    return DEFAULT_CONFIG
  }

  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<TweedConfig>
    return { ...DEFAULT_CONFIG, ...raw }
  } catch {
    return DEFAULT_CONFIG
  }
}

export const loadConfigEffect: Effect.Effect<TweedConfig> = Effect.sync(loadConfig)
