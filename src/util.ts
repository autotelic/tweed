import { createHash } from "node:crypto"
import { basename } from "node:path"
import type { Author, SessionSnapshot } from "./schema.ts"

export const hash = (input: string): string =>
  createHash("sha256").update(input).digest("hex")

export const hueFor = (input: string): number => parseInt(hash(input).slice(0, 6), 16) % 360

export const shortId = (id: string): string => id.replace(/^ses_/, "").slice(0, 8)

/** The session's own id, without the `pi:` / `opencode:` key prefix. */
export const keySuffix = (key: string): string => key.slice(key.indexOf(":") + 1)

/** `pi · shakti-perms` / `opencode · tackle-factory` */
export const authorFor = (session: SessionSnapshot): Author => {
  const project = basename(session.directory) || "workspace"
  const name = session.source === "pi" ? `pi · ${project}` : `opencode · ${project}`
  const handle = `@${session.source === "pi" ? "pi" : "oc"}_${shortId(keySuffix(session.key))}`
  return { name, handle, hue: hueFor(session.key) }
}

export const clamp = (text: string, max: number): string => {
  const clean = text.replace(/\s+/g, " ").trim()
  if (clean.length <= max) return clean
  return clean.slice(0, max - 1).trimEnd() + "…"
}

export const timeAgo = (ts: number, now = Date.now()): string => {
  const seconds = Math.max(0, Math.round((now - ts) / 1000))
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h`
  return `${Math.round(seconds / 86400)}d`
}

export const compactNumber = (n: number | undefined): string => {
  if (n === undefined) return ""
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`
  return `${(n / 1_000_000).toFixed(1)}m`
}
