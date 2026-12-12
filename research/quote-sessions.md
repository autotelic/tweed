# Session quote-tweets

Status: design note. No product code changed.

This note answers one question concretely: **what would it mean for session A to quote-tweet
session B in tweed?** It is based on the local pi/opencode data as of 2026-12-12 and the current
tweed feed/card/action code.

The short version:

- A quote-tweet should quote a **session snapshot plus a relationship witness**, not another
  generated `FeedItem`. Generated posts are ephemeral; the relationship and its text need to
  survive a feed regeneration.
- The data strongly supports **opencode parent → child delegation** and **opencode fork**
  relationships. It supports **pi-intercom reply threads** historically, but not recently.
  It does **not** support a reliable pi subagent parent link from the session files alone.
- The lowest-risk first slice is to add a `quoted` block to existing opencode parent cards,
  showing the parent's most recent child session. It needs no new feed items, no LLM prompt
  change, and no new backend action.

---

## 1. What “quote tweet” should mean here

A real quote tweet is a post by A that embeds a post by B. In tweed, every post is generated,
and a quoted session may not have its own post in the current feed. So the useful model is:

> A quote block on A's feed item is a **directed relationship edge from A to B**, rendered as a
> compact B card: B's author, handle, status, and a short snapshot of the text that witnesses
> the relationship. The quote is resolved at generation time and carried in the feed. The
> extension never looks up B live.

This has three consequences:

1. B does not need a `FeedItem`. A subagent can be quoted without becoming a separate feed
   account.
2. The quoted text is relationship-specific (the task A delegated, the message B replied to,
   the fork point), not necessarily B's latest generated tweet.
3. Staleness is explicit (`available: false`) rather than a render-time database lookup.

The existing `FeedItem.quote` field is **not** this. It is a label/text excerpt from A's own
session excerpt, produced by the writer model (`"last output"`, `"diff"`, etc.). It is closer to
an image attachment than a quote tweet. Keep it, but add a separate `quoted` field.

A second gap matters for any quote work: `renderTemplateCard` does not render `item.quote` at
all today. Only the fallback custom card and the sheet render it. On real x.com, where a real
tweet template is usually available, the current quote excerpt is invisible. The new quote
block must be rendered in **both** the template and fallback paths.

---

## 2. What the local data actually contains

Counts below are live measurements, not estimates.

| Source | What it gives us | Count | Comment |
| --- | --- | ---: | --- |
| `opencode.db` `session_v2` | sessions | 1,161 | |
| `session_v2.parent_id` | parent → child | 387 | Strong structural link |
| `session_v2.fork_session_id` | fork → origin | 8 | Strong structural link |
| `session_v2.workspace_id` | workspace grouping | 0 | Not usable |
| `session_v2` recent (48h) | parents / children | 8 / 22 | 4 recent parents have children |
| `session_part` tool name `subagent` | delegation calls | 28 | `state.metadata.sessionID` names the child |
| `session_inbox` | cross-session inbox | 2 rows | Not a relationship source today |
| pi `intercom_sent` custom entries | outbound intercom messages | 2,430 | Includes `to`, `messageId`, sometimes `message.replyTo` |
| pi `intercom_received` custom entries | inbound messages | 48 | Includes `from`, `messageId` |
| pi intercom reply pairs | resolved `replyTo` → original `messageId` | 48 | All historical; **0 resolved pairs in the last 48h** |
| pi session header `parentSession` | pi lineage | 1 of 415 sessions | Real but extremely sparse |
| `pi-fabric-peer` custom entries | fabric participant labels | 65 | Not parent/child semantics |

### 2.1 opencode parent → child (strongest, recent)

Example chain in `/Users/togmund/.herdr/worktrees/tackle/factory-wiring`:

- Parent: `ses_d98870038ffeEMgrkoa3MFuZM7` — title
  `Running Alchemy Archil on macOS (fork #2)`; 10 direct children.
- Child: `ses_d94125e3affe7nTV8ogkwhRNY2` — title `Models provider resource`; directory
  `/Users/togmund/.herdr/worktrees/tackle/factory-wiring`.
- The parent contains a `subagent` tool part `call_8d668df3c64d4400aeef8e75` whose
  `state.metadata.sessionID` is the child id and whose `state.input.description` is
  `Models provider resource`. Its `state.input.prompt` is the actual delegated brief.

This is a real, reproducible relationship: `child.parent_id = parent.id`, corroborated by the
parent's own tool call. The child's latest text is substantial, e.g. the `Models provider
resource` child ends with an implementation summary (“Implemented the model endpoint as a
declared resource…”).

Other recent parents with children:

- `ses_d995269e9ffet51jJ5p2BSIjha` (`Running Alchemy Archil on macOS (fork #1)`) — 8 children.
- `ses_d9d15a7f7ffe8xkzJ6pSmtUwBc` (`Running Alchemy Archil on macOS`) — 3 children.
- `ses_d94155357ffe6tDe1ZhJlOhzXP` (`Initialize Git repo under Autatelec`) — 1 child, the
  session writing this note.

There are also children with titles like `Child session - 2025-08-15T…`, so `parent_id` is not
always a `subagent` tool call. Treat confirmed tool-call children as `delegated_*`; treat bare
`parent_id` children as a weaker `child_of` relation if precision matters.

There are **18 children whose parent is itself a fork**, e.g. the 10 children of fork #2. No
session has both `parent_id` and `fork_session_id` set, so a precedence rule is not needed.

### 2.2 opencode forks (strong, small, recent)

Fork chain:

- `ses_d9d15a7f7ffe8xkzJ6pSmtUwBc` → `ses_d995269e9ffet51jJ5p2BSIjha`
  (`Running Alchemy Archil on macOS (fork #1)`)
- `ses_d995269e9ffet51jJ5p2BSIjha` → `ses_d98870038ffeEMgrkoa3MFuZM7`
  (`Running Alchemy Archil on macOS (fork #2)`)

`fork_boundary` is a JSON object like `{"type":"before","messageID":"msg_266ae1…"}`. That is
better than quoting the origin's latest text: it names the exact point the fork branched from.
The lookup is more work than parent/child, but still deterministic.

### 2.3 pi-intercom reply threads (real, historical, not recent)

pi-intercom writes `custom` entries into the pi session JSONL:

- `intercom_sent`: `{ to, message: { text, replyTo? }, messageId, timestamp, subagent? }`
- `intercom_received`: `{ from, message: { text }, messageId, timestamp, subagent? }`

`message.replyTo` on a sent message points at the original sender's `messageId`. Pairing those
two gives a real conversation edge. There are 2,430 sent records, 53 distinct `replyTo` values,
and 48 resolved historical pairs.

Concrete historical thread:

- `01a1fb1d` sends to `01a1f0c4`: “Docs are with you for review — so: what else can I take,
  now, without touching packages/factory/src?”
- `01a1f0c4` replies with `replyTo` set to that message: “Take 1, 2, 3, and 4, in that order —
  all docs/fixtures, no src…”
- The reply is logged in `01a1f0c4`'s transcript as `to: subagent-chat-01a1fb1d-dd52-7136`,
  while the original send used the short id `01a1f0c4`. Any resolver must handle both names and
  short ids.

The problem for a first slice is recency: **0 resolved reply pairs fall inside tweed's default
48h lookback.** The recent intercom traffic is one-way sends to subagent-chat peers, not
replies. A reply-quote feature would be correct but mostly dormant on today's feed.

There are also 1,967 `intercom_sent` entries across 386 session files, so scanning all JSONL on
every generation is not free. This wants a cache, not an eager full scan.

### 2.4 pi `parentSession` (real, one instance)

One pi session header contains a parent file path:

- Child: `01a2379c-8720-7557-8172-65a8df6c1293` (`…/tackle-opencode-go/…`).
- `parentSession`: `/Users/togmund/.pi/agent/sessions/--Users-togmund-autotelic-tackle--/2026-11-28T20-11-34-206Z_01a223c8-d5be-7768-b397-545a92f1a0e6.jsonl`.
- The child's first user message is identical to the parent's first user message, which is
  consistent with a fork/resume.

This is a real lineage field, but one instance in 415 sessions. Do not build a general pi
parent feature on it yet.

### 2.5 pi subagents: do not infer from the name

`subagent-chat-<id>` is the default intercom display alias for an **unnamed** session
(`DEFAULT_UNNAMED_SESSION_ALIAS_PREFIX = "subagent-chat"` in pi-intercom). It is not proof that
the session was spawned by another session.

There is a real subagent metadata path in pi-intercom: `contact_supervisor` writes
`intercom_sent` entries with `subagent: { runId, agent, index }`, and relay events use
`subagent-control` / `subagent-result`. But the local corpus has **zero** `intercom_sent`
entries containing `subagent`, so there is no data to support a pi subagent parent link here.
The only pi parent link we can defend is `parentSession`, and it is sparse.

### 2.6 Not relationships

- `workspace_id` is null for every row.
- `session_inbox` has two unrelated rows.
- Herdr panes/tabs are useful for “open this session”, not for lineage.
- `pi-fabric-peer` labels are fabric participants, not parent/child or message edges.

---

## 3. Current tweed model, as it constrains the design

`src/schema.ts`

- `FeedItem` includes `quote?: Quote | null`, where `Quote = { label, text }`.
- `ActionId = "prompt" | "continue" | "approve" | "fork"`.
- `ActionRequest = { itemId, action, text? }`; there is no target field.
- The schema is strict: adding a producer field requires the schema change in the same pass.

`src/generate.ts`

- The writer model gets a `SessionDigest` and returns one post per session.
- `quote` is generated from the session's own excerpt, not from another session.
- `toItem` is the single place where a `SessionSnapshot` becomes a `FeedItem`.

`src/state/opencode.ts`

- The main query filters `parent_id is null`, so child sessions are currently invisible.
- It already joins `session_part` for last text and last tool; adding a child lookup is a small
  extension, not a new data source.

`src/state/collect.ts`

- Selects the most recent sessions, dedupes by key, and slices to `maxSessions`.
- Any new child session must be deliberate; dumping 387 children into this list would swamp it.

`src/actions.ts`

- Actions are per `FeedItem`. `open` is handled specially and can focus/create a herdr tab.
- `openInHerdr` already matches on `sessionId` / session-key suffix and directory.
- `pi` writes go through pi-intercom; `opencode` writes go through
  `opencode run --session <id>`.

`extension/content.js`

- `renderTemplateCard` (the normal path on x.com) does **not** render `item.quote`.
- `renderCustomCard` (fallback) and `openSheet` do render `item.quote`.
- The action row is driven by `item.actions`; the sheet adds an `open` button separately.
- Clicking the card body opens the sheet; a quote block needs `stopPropagation`.

---

## 4. Proposed model

### 4.1 Schema addition

```ts
export const QuoteRelation = Schema.Literals([
  "delegated_to",   // item is the parent; quoted is the child it spawned
  "delegated_by",   // item is the child; quoted is the parent that spawned it
  "child_of",       // structural parent_id only, no confirmed delegation call
  "forked_from",    // item was forked from quoted
  "replied_to",     // item sent an intercom message replying to quoted
  "quoted",         // generic relationship
])
export type QuoteRelation = typeof QuoteRelation.Type

export const QuotedSession = Schema.Struct({
  relation: QuoteRelation,
  sessionKey: Schema.String,
  source: SessionSource,
  sessionId: Schema.String,
  directory: Schema.optional(Schema.String),
  author: Author,
  status: SessionState,
  text: Schema.String,          // clamped snapshot, not a live lookup
  timestamp: Schema.Finite,     // when the witness happened / quoted session updated
  available: Schema.Boolean,    // false = source session is gone/archived
  evidenceId: Schema.optional(Schema.String), // messageId, tool call id, fork boundary id
})
export type QuotedSession = typeof QuotedSession.Type
```

Add to `FeedItem`:

```ts
quoted: Schema.optional(Schema.NullOr(QuotedSession)),
```

Keep `quote` as the existing local excerpt. Do not overload it: the sheet should be able to show
both “latest excerpt” and “quoted session”.

The quoted block is self-contained. It carries enough to render and to open the quoted session:
`source`, `sessionKey`, `sessionId`, `directory`, `author`, `status`, `text`, `available`.

### 4.2 Detection matrix

| Relationship | Detection | Confidence | Quote text | First slice? |
| --- | --- | --- | --- | --- |
| opencode delegation, parent → child | `session_v2.parent_id`; corroborate with parent `subagent` tool part whose `state.metadata.sessionID = child.id` | High | Child's latest text, or delegation description + brief opening | **Yes** |
| opencode delegation, child → parent | Same edge, opposite direction | High | Parent's `state.input.description` / `state.input.prompt` | Later |
| opencode fork | `fork_session_id`; optionally `fork_boundary.messageID` | High | Origin's title/latest text, or the message at the boundary | Later |
| pi intercom reply | sender's `intercom_sent.message.replyTo` matches an earlier `messageId` in another session's transcript | High when both files exist; stale-prone | The original ask's text | Later |
| pi `parentSession` | session header field | High but sparse (1 case) | Parent title / first user message | No |
| pi subagent | not reliably encoded; `subagent-chat-*` is just an alias | Low | — | No |
| workspace / herdr / inbox | no durable relationship edge | — | — | No |

The important negative result: **there is no reliable pi subagent parent relationship in the
local data.** If a future pi version writes `subagent` metadata on every `intercom_sent` entry,
revisit this. Today, a pi quote feature should be built on explicit `replyTo` or `parentSession`,
not on session names.

### 4.3 Rendering

Card (template and fallback paths):

- After the post text, render a bordered block, analogous to `.tweed-quote` but a new class
  (`.tweed-quoted`) so it does not collide with the excerpt.
- Header: small author initial/hue dot, author name, `@handle`, status dot, and the relation
  label (`delegated to`, `forked from`, `replying to`).
- Body: clamped quoted text, 2–3 lines with ellipsis.
- Footer/affordance: “Open quoted session” or a chevron; clicking opens a read-only quote sheet.
- If `available === false`, show a muted “quoted session unavailable” label and disable the
  open/reply controls.

Sheet:

- New section “quoted session” with relation, author, status, full quoted text, and an
  “Open in herdr” button when `available`.
- Keep the existing “latest” / “last tool” sections for the item's own session.

Do not clone X's native quote-card DOM. `captureTemplate` deliberately strips quote cards, and
X's quote markup is more brittle than the tweet shell. A custom block inside the cloned article
is easier to keep correct.

### 4.4 Actions that belong to the quote

Recommended taxonomy:

1. **Open quoted session** — the only action that belongs in the first slice. It is read-only
   from tweed's point of view and reuses `openInHerdr`. Add either:
   - a new `ActionId` `"open-quoted"`, or
   - a `target?: "quoted"` field on `ActionRequest`.
   `performAction` resolves `item.quoted`, checks `available`, and calls a generalized
   `openInHerdr` with the quoted session's `source` / `sessionKey` / `sessionId` / `directory`.
2. **Reply across sessions** — valuable but later. For a pi quote target, use
   `pi-intercom send --to <quoted.sessionId>`. For an opencode target, use
   `opencode run --session <quoted.sessionId> <text>`. This is a real write into the quoted
   session (a user turn for opencode, an intercom message for pi); it needs the existing prompt
   length/empty checks and an explicit confirmation. Do not put it in the first slice.
3. **Approve the ask** — **no.** There is no durable “pending ask” state on disk. pi-intercom's
   pending asks live in the broker, and an opencode delegation is already running. An approve
   button on a quote would be ambiguous and would duplicate the existing approve action on the
   item. If “waiting on a reply” is ever needed, it must come from a live broker state, not from
   the quote snapshot.

### 4.5 Stale / broken behavior

- Quote resolution happens at generation time only. The extension never queries the database or
  the broker to render a quote.
- `available: false` means the quoted session's artifact is gone or archived. Render the
  snapshot if we have one, dim the block, and disable open/reply.
- If the witness text cannot be resolved, **omit the quote**. Do not synthesize a quote from a
  title alone if the relationship claims a specific message that is missing.
  - Intercom reply: if `replyTo` cannot be resolved to a sent message in the lookback window,
    drop the quote.
  - Fork: if the origin row is gone, drop it; if only the boundary message is gone, fall back to
    the origin title and mark `available: false` only if the session itself is gone.
  - Parent/child: if the child row exists but has no usable text, use its title; if the child row
    is gone, drop it.
- Never quote the item itself (`quoted.sessionKey === item.sessionKey`).
- If a quote edge is dropped, do not fail generation. Add at most one `warnings` entry per pass,
  not one per session.

### 4.6 Privacy

A quote is rendered on x.com just like post text. Intercom messages can be long, technical, and
contain local paths or operational details. For the first slice, prefer the delegation
**description** and a short prompt opening over raw message bodies. For a later intercom slice,
clamp aggressively and consider a first-line / title-only mode. There is no secret scanner in
tweed today.

---

## 5. First slice: parent quotes its most recent child

### Why this slice

- Detection is a single indexed SQL relation (`parent_id`), already present and recent:
  22 recent children across 4 recent parents.
- It does not change which sessions are in the feed. The parent remains the posting account;
  the child appears only inside the quote block. No `maxSessions` flooding, no new account
  selection logic.
- It does not change the writer prompt. The quote is structured data; the generated post stays
  derived from the parent's own transcript. This avoids prompt-injection and hallucination
  risk from quoted text.
- It needs no new backend action to be useful: a read-only quote sheet is enough to inspect the
  child. “Open quoted session” is a small, separately testable follow-up.
- It fixes the existing renderer gap: implement the quote block in both `renderTemplateCard` and
  `renderCustomCard`, and in `openSheet`.

The tradeoff: subagents do not get their own posts in this slice. The child is visible as quoted
context, not as an account. That is deliberate; the child-as-author version is the next slice,
and it is the point where feed-size policy matters.

### Detection

For each opencode parent already selected for the feed:

```sql
select c.id, c.title, c.directory, c.model, c.time_updated, c.cost,
       c.tokens_input, c.tokens_output
  from session_v2 c
 where c.parent_id = ?
   and c.time_updated >= ?
   and (c.time_archived is null or c.time_archived = 0)
 order by c.time_updated desc
 limit 1;
```

Then look up the delegation call for the quote text:

```sql
select json_extract(data, '$.state.input.description') as description,
       json_extract(data, '$.state.input.prompt') as prompt
  from session_part
 where session_id = ?
   and type = 'tool'
   and json_extract(data, '$.name') = 'subagent'
   and json_extract(data, '$.state.metadata.sessionID') = ?
 order by time_created desc
 limit 1;
```

`?` order: parent id, cutoff, parent id, child id.

Quote text choice:

1. `description` (the child's title / task name), plus the first sentence of `prompt` if it fits.
2. If no tool part, the child's title.
3. If the child's latest text is more informative than the title and fits, prefer a clamped
   child latest-text snippet. Be consistent: do not mix “task description” and “child result” in
   the same relation without a label that says which one it is.

For the first slice, I would use the **delegation description + prompt opening**, because that
is the actual thing the parent said to the child. The child's latest text is better once the
child becomes the author in the next slice.

Author/status for the quoted child:

- `authorFor(childSnapshot)` — this gives the same project name as the parent when they share a
  directory, but a different handle/hue. That is fine and expected in a fake timeline.
- `status` from the existing opencode state heuristic (`time_updated` within 2 minutes →
  `working`, else `idle`).
- `timestamp` = child `time_updated`.

### Proposed schema addition

Use the `QuoteRelation` / `QuotedSession` definitions in §4.1. For this slice the relation is
`delegated_to` when the `subagent` tool part confirms the child, `child_of` when only
`parent_id` confirms it.

Add to `FeedItem`:

```ts
quoted: Schema.optional(Schema.NullOr(QuotedSession)),
```

### Sample feed item

This is a parent item with a quoted child. Numbers/ids are from the real local data; the prompt
text is clamped and elided.

```json
{
  "id": "tw_c4a9e1f07b2d",
  "sessionKey": "opencode:ses_d98870038ffeEMgrkoa3MFuZM7",
  "source": "opencode",
  "sessionId": "ses_d98870038ffeEMgrkoa3MFuZM7",
  "directory": "/Users/togmund/.herdr/worktrees/tackle/factory-wiring",
  "author": {
    "name": "opencode · factory-wiring",
    "handle": "@oc_d9887003",
    "hue": 197
  },
  "timestamp": 1797107204000,
  "text": "Forked the bench wiring twice, then handed the model-provider resource to a subagent while I keep the stack alive.",
  "detail": {
    "title": "Running Alchemy Archil on macOS (fork #2)",
    "lastText": "End-to-end pass is green; the model endpoint is now a declared resource.",
    "lastTool": "subagent"
  },
  "quote": null,
  "quoted": {
    "relation": "delegated_to",
    "sessionKey": "opencode:ses_d94125e3affe7nTV8ogkwhRNY2",
    "source": "opencode",
    "sessionId": "ses_d94125e3affe7nTV8ogkwhRNY2",
    "directory": "/Users/togmund/.herdr/worktrees/tackle/factory-wiring",
    "author": {
      "name": "opencode · factory-wiring",
      "handle": "@oc_d94125e3",
      "hue": 211
    },
    "status": "idle",
    "text": "Models provider resource — work in …/factory-wiring (branch factory/wiring); do not touch the control repo…",
    "timestamp": 1797107058000,
    "available": true,
    "evidenceId": "call_8d668df3c64d4400aeef8e75"
  },
  "status": "working",
  "metrics": {
    "model": "deepseek-v4.1-flash",
    "tokens": 184000,
    "cost": 0.42,
    "tool": "subagent",
    "messages": 36,
    "tools": 12
  },
  "actions": ["prompt", "continue", "approve", "fork"]
}
```

### Implementation sketch (not applied)

1. `src/schema.ts`: add `QuoteRelation`, `QuotedSession`, and `quoted` on `FeedItem`. Add a
   schema-decode test with a quoted item.
2. `src/state/opencode.ts`: add `collectOpencodeDelegations(cfg, parents, now)` that returns a
   map `parentKey -> QuotedSession fields + child snapshot`. Reuse the existing last-text query.
3. `src/state/collect.ts`: after selecting the parent sessions, attach delegation metadata to
   matching opencode snapshots. This can live on `SessionSnapshot` as an optional
   `quoted?: QuotedSession`; generation then copies it mechanically.
4. `src/generate.ts`: `toItem` copies `session.quoted` into `FeedItem.quoted`. No prompt change.
5. `extension/content.js`: render `item.quoted` in `renderCustomCard`, `renderTemplateCard`,
   and `openSheet`; click opens a read-only quote sheet. Add `stopPropagation`.
6. `extension/content.css`: `.tweed-quoted` variants of the existing quote styles, plus a muted
   `available: false` state.
7. Optional follow-up: `open-quoted` action. Generalize `openInHerdr` to take a small
   `SessionTarget` (`source`, `sessionKey`, `sessionId`, `directory`, `handle`) so the quoted
   target and the item target share the same matcher.

### Tests

- Feed decoding accepts a `quoted` object and a `quoted: null`.
- A parent with no children produces no `quoted` field.
- A parent with an archived only child produces no quote.
- A quote with `available: false` still decodes and renders (manual browser check).
- Manual: open x.com with a template available and confirm the quote block appears in the
  template path, not only the fallback card.

### Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Child sessions crowd the feed if we later add them as items | First slice does not add items; use a separate cap when that changes |
| `parent_id` includes non-subagent “Child session” rows | Use `child_of` unless the parent has a matching `subagent` tool part |
| Parent and child share a project name, so the quote looks self-referential | Different handle/hue; show the handle prominently |
| Delegation prompt contains paths/operational detail | Clamp and prefer `description` + a short prompt opening |
| Quote text is stale relative to the parent's current work | `timestamp` + `available`; the quote is a snapshot, not a live claim |
| Existing quote excerpt is invisible in the template path | This slice must add rendering to both paths, not only fallback |

---

## 6. Deferred slices

### 6.1 Forks (`forked_from`)

Small and deterministic. Use `fork_session_id`; resolve the origin's text at
`fork_boundary.messageID` if possible. Two recent forks, so it would show up. The reason to defer
is the boundary lookup and the fact that a fork duplicates history, so the quote can look like
the item quoting itself. Label it clearly (“forked from”) and prefer the boundary message over
the origin's latest text.

### 6.2 Child-as-author (`delegated_by`)

This is the richest version: the subagent gets a post and quotes the task it was given. It also
makes the fake timeline feel like a real conversation. It requires:

- adding selected child sessions to the feed (cap one per parent, probably append rather than
  compete with `maxSessions`);
- changing `collectOpencodeSessions`' `parent_id is null` filter;
- deciding whether parent and child both quote each other (pick one canonical direction).

Do this after the first slice proves the quote rendering and the parent-side detection. The
schema already supports it (`delegated_by`).

### 6.3 pi-intercom replies (`replied_to`)

High semantic value, but currently dormant: 0 resolved reply pairs in the last 48h. It also
requires:

- indexing `intercom_sent` by `messageId` across all pi JSONL files (cache by file mtime/size);
- resolving `to` names (`subagent-chat-<uuid>`, 8-hex short id, nickname) to a session;
- handling missing originals as “no quote”, not a broken quote.

Revisit when pi conversations are active again or when the lookback is widened. Do not ship it
first just because the historical corpus looks impressive.

### 6.4 pi `parentSession`

Only one local instance. Parse it if cheap, but do not build a feature on it yet. It is useful
as a corroborating signal when a pi session is a fork/resume.

### 6.5 Reply across sessions and approve

Reply is a real write into another session. For pi, use the existing intercom CLI. For opencode,
`opencode run --session <id>` injects a user turn into the quoted session; that is not the same
as a peer message and should be labeled honestly (“send a turn to this session”). Approve has no
durable ask state and should not be added.

---

## 7. Open questions

1. **Canonical direction.** For a delegation edge, should the parent quote the child
   (`delegated_to`, first slice) or the child quote the parent (`delegated_by`, richer)? Do not
   render both for the same edge; it reads as two accounts quoting each other.
2. **One quote or many.** A parent can have 10 children. The first slice uses only the most
   recent; is “+9 more” needed, or is one enough?
3. **Should the writer know?** The first slice keeps the quote out of the prompt. If the post
   text should react to the quoted child, add a structured `quoted` hint to the digest, but
   treat the quoted text as untrusted data and keep it separate from instructions.
4. **Privacy threshold.** Intercom bodies are much more sensitive than titles. Decide whether a
   quote block may ever show a raw intercom body, or only a task description/first line.
5. **Quote of a generated post vs session snapshot.** The proposed model quotes a session
   snapshot. If tweed later wants item-to-item quote tweets, add an optional `quotedItemId` and
   resolve it after generation. Do not make the first slice depend on feed ordering.

The data supports the first slice and the fork slice. It does not support a pi subagent parent
feature today, and it does not support “approve the ask” from stored state. Those are the two
places to stay skeptical.
