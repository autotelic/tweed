import type { TweedConfig } from "./config.ts"
import { postIsUsable } from "./writer.ts"
import type { HandoffKind } from "./schema.ts"

export interface EditorInput {
  label: HandoffKind
  beat: string
  project: string
  context?: string
}

export interface EditorOutput {
  post: string
  model: string
}

/**
 * The tiny editor is an optional local process (ONNX, llama.cpp, whatever the
 * training harness exports) behind a small HTTP contract. The pack still
 * decides the handoff and the beat; the model only rewrites the line. If the
 * process is absent, slow, or unfaithful, the pack's line is used.
 */
export const editWithModel = async (
  cfg: TweedConfig,
  input: EditorInput,
): Promise<EditorOutput | null> => {
  if (cfg.editorUrl.length === 0) return null
  try {
    const response = await fetch(`${cfg.editorUrl.replace(/\/$/, "")}/edit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(cfg.editorTimeoutMs),
    })
    if (!response.ok) return null
    const body = (await response.json()) as { post?: unknown; model?: unknown }
    if (typeof body.post !== "string") return null
    const post = body.post.trim()
    if (post.length === 0 || post.length > 220) return null
    if (!postIsUsable(post, input.beat)) return null
    return {
      post,
      model: typeof body.model === "string" ? body.model : "editor",
    }
  } catch {
    return null
  }
}
