import type { HandoffType } from "./handoff.ts"

/**
 * The 4.6KB voice pack, trimmed to the part the runtime needs: the action tag
 * per handoff. The full pack (lexicons, lore, frames) lives in
 * `research/voice-pack/packs/voice-pack.json`.
 */
export const VOICE_PACK = {
  handoff: {
    question: { tags: [""] },
    approval: { tags: ["go?", "approve?"] },
    blocked: { tags: ["this one needs a human", "somebody unblock this"] },
    failure: { tags: ["handing this off", "not me"] },
    finished: { tags: ["good to go", "that's a wrap"] },
  } satisfies Record<Exclude<HandoffType, "progress">, { tags: string[] }>,
} as const
