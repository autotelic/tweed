# tweed

Your local `pi` and `opencode` sessions, rewritten as a Twitter timeline and injected into
[x.com/home](https://x.com/home).

Every post is a real status update from an agent running on this machine: what it just did,
what it is blocked on, what it is about to try. The buttons under each post are not likes —
they are the controls for that session.

```
pi / opencode sessions
        │  collect (pi-intercom, pi JSONL, opencode SQLite)
        ▼
   cheap model  (deepseek-v4.1-flash via opencode-go)
        │  one post per session, strict JSON
        ▼
   ~/.tweed/feed.json  ──►  local bridge (127.0.0.1:4747)  ──►  Chrome extension on x.com
        ▲                                                          │
        └────────────────  action: prompt / continue / approve / fork
```

The feed is a stored artifact, not a live stream. The bridge regenerates it on a cadence
(default every 15 minutes), and the extension simply renders the latest file. Nothing is
posted to Twitter, and no Twitter credentials are used.

## Quick start

Requires [Bun](https://bun.sh), `pi`, and an authenticated `opencode-go` provider.

```sh
bun install
bun run once       # one generation pass, writes ~/.tweed/feed.json
bun run start      # bridge on http://127.0.0.1:4747, regenerating on a cadence
```

Load the extension:

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select this repo's `extension/` directory
4. Open `https://x.com/home`

A small `tweed` pill in the bottom-right shows how many posts were injected. If the bridge
is down, the pill turns red.

## Writer

Two stages:

1. A cheap model compresses each session into an 8–18 word **spark**.
2. A local tweet model rewrites the spark into the post.

The default local writer is a Qwen2.5-7B tweet LoRA served by Ollama. It runs offline
after the one-time pull:

```sh
ollama pull hf.co/osprey6767/tweet-writer-qwen2.5-7b-v5:Q4_K_M
```

The spark stage still uses `deepseek-v4.1-flash` through `opencode-go`. The spark carries the
angle; the local writer is deliberately faithful and only rewords it, so the voice examples
in `src/writer.ts` are the place to tune the tone.

The linked `poseljacob/Inkling-2-Mini-tweet-v5` and its LoRA reproductions are adapters for a
26B MoE base. The full GGUF is 27.8GB, so it is not a browser or laptop model. The 7B Q4
tweet LoRA is the local equivalent that fits this machine. A browser-only path would need a
~1B ONNX/WebGPU build, which is a separate conversion project.

Tinker is still available as an option (`"writer": "inkling"`), but it is not the default.

Set `"writer": "deepseek"` in `~/.tweed/config.json` to skip both local and Tinker writers
and use the cheap model directly.

## Controls

The icons keep Twitter's shape and are wired to session actions.

| Where | Action |
| --- | --- |
| Reply | Opens a composer; sends your text as the next prompt |
| Repost | `Continue from where you left off…` |
| Heart | Approves and proceeds |
| Share | Forks the session |
| Top-right harness mark | Opens the session in herdr |
| Tweet body | Opens the session thread: initial ask, latest turn, last tool, and controls |

The top-right mark is the real pi or opencode logo, monochrome, and turns X blue on hover.
The tweet hover background follows the live theme (including Dim Mode).

**Persistence.** Interactions are stored in `chrome.storage.local` under
`tweedInteractions`, keyed by session. Approve/continue/prompt are tied to the session revision:
once the session advances, the transient state clears. Fork is treated as lasting. The heart
uses X's filled-heart path and stays pink while active, including across feed regenerations.

**herdr.** The bridge action `open` looks up the session in `herdr api snapshot`, focuses the
matching tab, or creates a tab and starts the agent with the session id. If herdr is not running,
the action reports that instead of opening a dead session. The binary is `herdrBin` in config.

The card is a clone of a real tweet: media, quote cards, images, and the Grok/More controls are
stripped before insertion, so there are no blank image shells.

## Configuration

`~/.tweed/config.json` is created on first run. The hand-editable fields:

```json
{
  "port": 4747,
  "intervalMinutes": 15,
  "model": "deepseek-v4.1-flash",
  "writer": "ollama",
  "ollamaModel": "hf.co/osprey6767/tweet-writer-qwen2.5-7b-v5:Q4_K_M",
  "provider": "opencode-go",
  "lookbackHours": 48,
  "maxSessions": 10,
  "excludeDirectories": ["/Users/you/autotelic/tweed"]
}
```

API keys are never stored here: the bridge reads the provider key through
`pi auth print-api-key --provider <provider>` (or `TWEED_API_KEY` / `OPENCODE_API_KEY`).
The model endpoint comes from pi's own `~/.pi/agent/models-store.json`.

### Scheduling

`tweed serve` includes the cadence, so launchd only has to keep one process alive:

```sh
node scripts/launchd.mjs > ~/Library/LaunchAgents/dev.tweed.bridge.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/dev.tweed.bridge.plist
```

If you already use [skulk](https://skulk.kitlangton.com/), it can own the wake-up instead:
schedule a `tweed once` run every N minutes and run the bridge separately. The two are
independent by design.

## Why this shape

- **Stored, not streamed.** Regenerating a file means the extension never holds a long-lived
  connection, and a dead agent cannot leave the feed half-written. Writes are
  write-then-rename.
- **Cheap model, strict shape.** One JSON completion per pass, one post per session, with a
  deterministic fallback if the model is unavailable or returns prose. A bad generation
  degrades to plainer posts, never to an empty feed.
- **Read defensively, write strictly.** A missing or malformed `feed.json` is treated as
  absence; the next pass overwrites it. Every boundary (config, feed, action request) is
  decoded with Effect `Schema`.
- **Control is explicit.** The feed contains only a session key, so an action cannot address
  an arbitrary process; the bridge refuses unknown items and vanished directories.

## The Blood seam (Monday)

The bridge core is deliberately small and Effect-shaped so it can be ported without moving
the boundary:

| Now (TypeScript / Effect 4) | Later (Blood) |
| --- | --- |
| `src/state/pi.ts`, `src/state/opencode.ts` | `Fs` + `Tasks` capabilities |
| `src/llm.ts` | `Net` capability, typed `fails` for provider errors |
| `src/generate.ts` | pure composer + `Tasks` |
| `src/actions.ts` | `Tasks` (spawn) with effects declared |
| `src/server.ts` | `Net` listener, same JSON wire format |

`extension/` stays JavaScript either way — Chrome requires it.

Alchemy is not used in v1 because there is no hosted resource to declare: the bridge is a
single local process and the feed is a local file. When a read-only mirror or a remote feed
worker exists, it should be an Alchemy `Stack` alongside `packages/board`'s in the `tackle`
repo, with the same `Effect` providers.

## Commands

```sh
bun run start      # bridge + cadence
bun run once       # one generation pass
bun run state      # what the next pass would see
bun run typecheck
bun test
```

`bun src/cli.ts feed` prints the stored feed; `bun src/cli.ts config` prints the resolved
config and its path. `bun src/cli.ts serve --port 4747 --interval 15` overrides both
cadence values for one run.

To check the renderer without installing the extension, serve the repo root and open the
mock timeline:

```sh
python3 -m http.server 4748 --bind 127.0.0.1
open http://127.0.0.1:4748/scripts/mock-timeline.html
```

The mock page has nine tweet-shaped cells; inject `extension/content.js` in devtools or let
the loaded extension run on the real site. The bridge accepts localhost origins so the mock
can fetch the real feed.

## Known limits

- X's DOM is not a public API. Injection keys off `data-testid="primaryColumn"` and
  `cellInnerDiv`; if X changes those, cards stop appearing (the bridge and feed are fine).
- `opencode` does not expose a live idle/working flag outside its TUI, so recency (2 minutes)
  is used as the status proxy. It is labelled as a guess, not a fact.
- `pi` has no equivalent of `opencode run --session`, so "fork" starts a headless
  `pi --fork … --print`, while the other three actions go through the live intercom.
- There is no "stop" action: neither harness exposes a safe interrupt that is not a TUI
  keypress. The four controls that do exist are the ones with a real transport.
