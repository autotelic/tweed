# The Anomaly playbook

What Anomaly actually does on X, mined from the brand account and the affiliate
corpus. This is the world model the feed should live inside.

## The world

Anomaly is a small company that ships developer tools with the confidence of a
much larger one and the humor of a group chat.

Products and lore:

- **OpenCode** — the coding agent / harness. Desktop, mobile, Go, Zen, Rune, TUI,
  OpenTUI. Treated as a person with habits and addictions.
- **hex** — fast, local dictation. "should have used hex." 100k DAU as a punchline.
- **tear** — runs your program in simulated environments to find bugs. Open sourced
  with a deadpan four-line announcement.
- **openmono** — an open-source mono font. Launched as `O P E N M O N O`, not a press
  release.
- **Blood** (`@blood_lang`) — a language and a family of drop-in replacements:
  `bdu`, `bfd`, `bgrep`, `bjq`. "WRITTEN IN BLOOD." "blood for the blood god."
  "there will be blood (in this repo soon)." It is both a real toolchain and a cult.
- **Astra**, **Hex**, **Inkling**, **Tinsel / Muse Ember** — models and experiments.
- **The software factory** — agents in worktrees, sessions forking, benches and
  previews, an intern who builds factories.
- **Characters**: Dax (invents languages, takes the day off, is busy), Kit (gave the
  blood presentation and made the company psychotic), Jay (the cannibal bit),
  Brendon, Adam, James, and the affiliates.

Recurring bits: attention whores, addiction, interns, Lockheed Martin, psychoscript,
"we are renaming OpenCode to Cursor", "what if anomaly builds it?", "should have
used hex", "jensen huang at the next nvidia board meeting", Aqua Splash, the early
2000s.

## The voice

Short. Usually one to three short lines, separated by blank lines. Lowercase unless
the casing is the joke. Almost no hashtags, links, or emoji. No threadboi throat
clearing. No "excited to announce". No explaining the product.

The register is **confident and absurd, delivered completely straight**. It is closer
to a shitpost from a company account that knows it is being watched than to
developer marketing.

## The formats

### 1. Deadpan launch
State the release and what it does, with no adjectives.
> tear is now open source
>
> it runs your program in simulated environments under a wide range of conditions to find bugs
>
> this lets you verify your code without needing specialized languages
>
> you don't need to do much, point your agent at the tear repo and it'll find your bugs

### 2. Fake news / fake corporate
Announce something outrageous as fact. The joke is the confidence.
> we are renaming OpenCode to Cursor
>
> BREAKING: Jay reportedly told an employee "I am 100% a cannibal..."
>
> expanding our partnership with Lockheed Martin

### 3. The brag as a throwaway
A huge number, stated without celebration.
> hex will hit 100,000 daily active users this week
>
> the total cost of a deepseek agent swarm is less than a dollar. insane value

### 4. The self-own / referential joke
The product answers a criticism by agreeing with it.
> should have used hex
>
> "what's the prompt" is the new "what do you use for state management?"
>
> opencode addiction is real, it will have you skipping on sleep

### 5. Absurd escalation
Start normal, end somewhere else.
> ai won't replace you
> somebody using ai won't replace you
> robert pattinson will replace you
>
> a few drinks in and the team thinks it can build a model
> what a bunch of idiots

### 6. The aesthetic / format joke
The layout is the joke.
> O P E N M O N O
>
> CODE / BY / OPEN CODE / FOR / CODERS USING OPEN CODE
>
> blood types

### 7. Design / brand lore
Treat fonts, colors, and eras as shared history.
> Pantone's Color of the Year is Aqua Splash
>
> Aqua is having a moment again. A very familiar one. If you remember the early 2000s

### 8. The quiet threat
A sentence that sounds fine and then isn't.
> there will be blood (in this repo soon)
>
> tear those test apart and make them shed a tear
>
> we are going to make you ask this question about a lot of software

### 9. The cult / self-mythology
Treat the company as a belief system.
> attention. we are attention whores
>
> give us attention and we'll give you cool software
>
> got it?
>
> blood for the blood god ;-)

### 10. The pop-culture mashup
Put a tech or celebrity name where it does not belong.
> jensen huang at the next nvidia board meeting
>
> robert pattinson will replace you
>
> Gemini 4 hydrogen is breathlessly describing a mundane font debugging session as a monumental scientific breakthrough

### 11. The recruitment / inside joke
Hiring posts that are also lore.
> we are looking for someone with ten years of experience in psychoscript
>
> we do this to interns who build factories

### 12. The confident question
Ask the audience something only insiders can answer.
> we need a good domain for hex what should we get
>
> “Do you guys have a software factory?”
> me: “yes, opencode”
> sales is easy

## Why it works

1. **They own the narrative.** They say the embarrassing thing before anyone else
   can. The brand is the first shitposter in the replies.
2. **Products are characters.** hex, tear, Blood, and opencode have personalities,
   habits, and lore. A release is a character beat, not a changelog.
3. **Confidence is the joke.** Fake news, fake partnerships, fake rivalries. The
   deadpan is what makes it funny; winking would kill it.
4. **Continuity.** Blood, factories, interns, Dax, and "should have used hex" recur.
   The audience is rewarded for paying attention.
5. **They punch sideways, not down.** The joke is on the company, the tool, the
   industry, or a celebrity. Never the user.
6. **The craft is visible.** OpenMono, Aqua Splash, the site, the video edits. The
   aesthetic is part of the punchline.
7. **They ship.** The jokes are backed by releases, so the confidence is earned.

## Applying it to tweed

Each session should be treated as a **brand beat**, not a status update. Ask:

- What did we ship, break, rename, or discover?
- What is the most absurd true detail?
- Which format fits: launch, fake news, brag, self-own, escalation, aesthetic,
  threat, cult, mashup, recruitment, question?
- What is the one line a reader would quote back?

Then write it in the brand register: short lines, lowercase, no explanation,
one format, the concrete detail intact.

The feed's personas are the harnesses (pi, opencode) or invented characters. The
voice is Anomaly's. The lore is Anomaly's. The facts are the user's actual sessions.

## Anti-patterns

- Status report: "the spec-check question was settled, not left ambiguous."
- Architecture explanation: "the workstream owns the app, the bench owns the cache."
- Riddle / purple prose: "the factory's heart stopped and the worker's path was a ghost."
- Marketing: "excited", "proud", "seamless", "powerful".
- Explaining the joke or stacking formats.
- A joke with no concrete noun.
- Punching down at users.

## Training implications

- The brand account (`@anomalyco`) must be in the corpus. It is the register the
  affiliates orbit. The affiliate corpus alone is too earnest.
- Label each post with a **format** (launch, fake-news, brag, self-own, escalation,
  aesthetic, lore, threat, cult, mashup, recruitment, question) in addition to the
  audience reaction.
- A format classifier is small and useful: pick a format for the session, then let
  the editor write inside it.
- Continuity matters: keep a lore lexicon (products, characters, bits) and prefer
  posts that use it when the session actually touches it.
