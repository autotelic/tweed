# tweed

Your local `pi` and `opencode` sessions, rewritten as a Twitter timeline and injected into
[x.com/home](https://x.com/home).

Every post is a real status update from an agent running on this machine: what it just did,
what it is blocked on, what it is about to try. The buttons under each post are the controls
for that session.

```
pi / opencode sessions
        │  collect (pi-intercom + pi JSONL, opencode SQLite via sqlite3)
        ▼
   Blood bridge (bin/tweed serve on 127.0.0.1:4747)
        │  voicepack writer + session GRU candidates
        │  tiny distilled ranker picks post + control mask (models/)
        ▼
   ~/.tweed/feed.json  ──►  Chrome extension on x.com
        ▲                          │
        └────── action: prompt / continue / approve / inspect / hold / fork / open
```

The feed is a stored artifact. The bridge regenerates it when the file is stale or on
`POST /api/generate`, and the extension renders the latest feed. Each generated post is
scored by the distilled ranker, which also chooses the session's active `controls` mask
(`reply`, `continue`, `approve`, `open`, `hold`, `fork`). The bridge expands the grounded
beat with a library of sardonic tags keyed by handoff kind, a retrieval bank of
teacher punchlines from `models/punchline-bank.tsv` (content-overlap filtered, digit-safe),
and a context-conditioned selector over the compact 270 KB teacher punchline bank
(`models/context-bank.tsv`, 4,025 train-only lines) plus generated punchlines from the
tiny 130 KB label-conditioned n-gram model (`models/ngram.bin`, safe-generic curriculum).
The selector matches session title/beat/state keywords (with light morphological matching
and vocabulary-rarity weighting), rejects digit/unsafe/ungrounded candidates, and picks the
best context-fitting line; ngram candidates are the fallback when no bank line clears the
context/grounded gate. Live output is currently **10/10 context-fit cards**, e.g.
`I kept refactoring after you narrowed the scope...`,
`I approved external sharing and closed the tab like a door.`,
`every relationship got a before and after, and no column for during.`, and
`readiness signed off; the enterprise remains a work in progress.`
The dedicated punch-only ranker (`models/punch-ranker.bin`, held-out AUC 0.797, **719/719**
held-out action states pass) is retained for ngram admission; repeated lines/tags are
avoided across the feed. Only action-requiring sessions are surfaced; progress-only
sessions are dropped. Model candidates that fail the
ranker threshold are gated out; the deterministic grounded post remains the fallback.
Generated and curated post candidates may use up to X's 280-character tweet limit so
long-beat blocked sessions still fit a generated punchline without truncating it.
Nothing is posted to Twitter.

## Build

Requires Blood (`~/.blood/bin/blood`).

```sh
./build.sh          # test, check, lint, build bin/tweed
```

`src/` is a Blood package. The bridge binary is native; `bin/` is ignored.

## Run

```sh
bin/tweed once       # one generation pass -> ~/.tweed/feed.json
bin/tweed serve      # HTTP bridge on http://127.0.0.1:4747
bin/tweed state      # print sessions the next pass would see
bin/tweed feed       # print the stored feed
bin/tweed config     # print resolved config + path
```

Load the extension from `chrome://extensions` → **Load unpacked** → `extension/`, then open
`https://x.com/home`.

### Launchd

`dev.tweed.bridge.plist` runs `/Users/togmund/autotelic/tweed/bin/tweed serve` with the repo
as its working directory and `~/.tweed/logs/bridge.log` for stdout/stderr.

## Endpoints

- `GET /api/health`
- `GET /api/feed` (regenerates if stale)
- `POST /api/generate`
- `POST /api/action` (`prompt`, `continue`, `approve`, `open`, `hold`, `inspect`, `fork`)
- `POST /api/collect`

## Controls

The icons keep Twitter's shape and are wired to session actions.

| Where | Action |
| --- | --- |
| Reply | Opens a composer; sends your text as the next prompt |
| Repost | `Continue from where you left off…` |
| Heart | Approves and proceeds |
| Grok slot | Opens the live session in herdr |
| Bookmark | Holds the handoff on the feed |
| Share | Forks the session |
| Top-right More | Inspect session details or dismiss from feed |

The card clones a real tweet and strips media/quote shells, so there are no blank boxes.

## Configuration

`~/.tweed/config.json` is created on first run. Hand-editable fields include `port`,
`intervalMinutes`, `writer`, `lookbackHours`, `maxSessions`, and `excludeDirectories`.

## Blood layout

| Path | What it is |
| --- | --- |
| `src/` | Native Blood bridge: config, collectors, handoff writer, actions, HTTP server, CLI |
| `extension/blood/` | Blood WASM core for the extension card contract (slots, tooltips, time, avatars) |
| `research/train/blood/` | Blood GRU/MLP tweet-model trainer, tokenizer, teacher-distilled ranker |
| `models/` | Tiny shipped artifacts: `ranker.bin`, `session-gru.bin`, `session-vocab.txt`, `ngram.bin`, `punch-vocab.txt`, `punch-ranker.bin`, `context-bank.tsv` |

**Chrome boundary.** Chrome requires a JavaScript extension entrypoint and DOM APIs are JS, so
`extension/content.js`, `background.js`, `popup.js`, and `offscreen.js` remain a thin host shim
around the Blood WASM core. Everything in the bridge and trainer is Blood.
