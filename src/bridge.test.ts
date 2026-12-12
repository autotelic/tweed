import { describe, expect, test } from "bun:test"
import { Effect, Schema } from "effect"
import { performAction } from "./actions.ts"
import { DEFAULT_CONFIG } from "./config.ts"
import { Feed, type FeedItem } from "./schema.ts"

const item: FeedItem = {
  id: "tw_test",
  sessionKey: "opencode:ses_test",
  source: "opencode",
  sessionId: "ses_test",
  directory: "/definitely/not/here",
  author: { name: "opencode · test", handle: "@oc_test", hue: 200 },
  timestamp: Date.now(),
  text: "A synthetic post.",
  quote: null,
  status: "idle",
  metrics: { model: "deepseek-v4.1-flash" },
  actions: ["prompt", "continue", "approve", "fork"],
}

const feed = {
  version: 1 as const,
  generatedAt: Date.now(),
  model: "deepseek-v4.1-flash",
  itemCount: 1,
  items: [item],
}

describe("feed", () => {
  test("decodes the wire shape", () => {
    expect(() => Schema.decodeUnknownSync(Feed)(feed)).not.toThrow()
  })

  test("rejects an unknown source", () => {
    const bad = { ...feed, items: [{ ...item, source: "carrier-pigeon" }] }
    expect(() => Schema.decodeUnknownSync(Feed)(bad)).toThrow()
  })
})

describe("actions", () => {
  test("an unknown feed item is refused, not thrown", async () => {
    const result = await Effect.runPromise(
      performAction(DEFAULT_CONFIG, feed, {
        itemId: "tw_missing",
        action: "continue",
      }),
    )
    expect(result.ok).toBe(false)
    expect(result.message).toContain("unknown feed item")
  })

  test("a missing session directory is refused before spawning", async () => {
    const result = await Effect.runPromise(
      performAction(DEFAULT_CONFIG, feed, { itemId: "tw_test", action: "continue" }),
    )
    expect(result.ok).toBe(false)
    expect(result.message).toContain("session directory is gone")
  })

  test("an empty prompt is refused", async () => {
    const result = await Effect.runPromise(
      performAction(DEFAULT_CONFIG, feed, {
        itemId: "tw_test",
        action: "prompt",
        text: "   ",
      }),
    )
    expect(result.ok).toBe(false)
    expect(result.message).toContain("needs text")
  })
})
