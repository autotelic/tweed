import { homedir } from "node:os"
import { join } from "node:path"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { Effect } from "effect"

export interface TweedConfig {
  /** Port for the local bridge. Bound to 127.0.0.1 only. */
  port: number
  /** How often `tweed serve` regenerates the feed. */
  intervalMinutes: number
  /** Cheap model used to write the posts (and the sparks for Inkling). */
  model: string
  /** Which writer turns sparks into posts. `spark` posts the spark as-is. */
  writer: "beat" | "spark" | "ollama" | "inkling" | "deepseek"
  /** Which model turns the last turns into a spark. */
  sparkWriter: "ollama" | "deepseek"
  sparkModel: string
  /** Local Ollama endpoint and model. */
  ollamaBaseUrl: string
  ollamaModel: string
  ollamaTimeoutMs: number
  /** Local punchline generator (optional). Empty disables the model stage. */
  punchlineUrl: string
  punchlineTimeoutMs: number
  /** Provider whose credentials are read through `pi auth`. */
  provider: string
  /** The Inkling v5 sampler on Tinker. */
  inklingModelPath: string
  inklingBaseModel: string
  pythonBin: string
  inklingTimeoutMs: number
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
  herdrBin: string
}

const home = process.env.TWEED_HOME ?? join(homedir(), ".tweed")

export const DEFAULT_CONFIG: TweedConfig = {
  port: 4747,
  intervalMinutes: 15,
  model: "deepseek-v4.1-flash",
  writer: "beat",
  sparkWriter: "ollama",
  sparkModel: "qwen3:4b",
  ollamaBaseUrl: "http://127.0.0.1:11434",
  ollamaModel: "hf.co/osprey6767/tweet-writer-qwen2.5-7b-v5:Q4_K_M",
  ollamaTimeoutMs: 180_000,
  punchlineUrl: "",
  punchlineTimeoutMs: 3000,
  provider: "opencode-go",
  inklingModelPath:
    "tinker://480f3ca7-0631-533b-9ae8-adc357c500ed:train:0/sampler_weights/unbiased_writer_v5-rest-final",
  inklingBaseModel: "thinkingmachines/Inkling-2-Mini",
  pythonBin: join(homedir(), "autotelic", "tweed", ".venv", "bin", "python"),
  inklingTimeoutMs: 180_000,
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
  herdrBin: join(homedir(), ".local", "bin", "herdr"),
}

/** The hand-editable subset. Derived paths stay out of the file. */
const HAND_EDITED: ReadonlyArray<keyof TweedConfig> = [
  "port",
  "intervalMinutes",
  "model",
  "writer",
  "sparkWriter",
  "sparkModel",
  "ollamaModel",
  "punchlineUrl",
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
 * Local secrets live beside the config, not in it: `KEY=value` lines in
 * `~/.tweed/env`. The file is read once per generation and handed to the
 * Python writer; the bridge process never needs it exported.
 */
export const readSecrets = (cfg: TweedConfig = DEFAULT_CONFIG): Record<string, string> => {
  const path = join(cfg.home, "env")
  if (!existsSync(path)) return {}
  const secrets: Record<string, string> = {}
  try {
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
      if (match) secrets[match[1]!] = match[2]!
    }
  } catch {
    return {}
  }
  return secrets
}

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
