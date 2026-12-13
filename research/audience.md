# The audience: who this feed is for

## The reader

Builders and close observers of coding agents. People who use OpenCode, pi, Claude
Code, Codex, Cursor; people who run agent swarms, watch sessions, write harnesses,
and argue about evals. Adjacent: AI Twitter, indie devs, tool nerds, a few investors
who lurk. They are extremely online and extremely allergic to marketing.

They know, without explanation:

- sessions, turns, tool calls, subagents, worktrees, context windows, tokens
- harness vs model, prompt vs scaffold, evals, benchmarks
- the difference between a demo and a real workflow
- the specific products: opencode, pi, herdr, and the team's running jokes

They do **not** need the architecture explained. Explaining it is the fastest way to
lose them.

## What they feel when a post is good

- **Recognition**: "that is exactly what this is like." The post names a thing they
  have felt but not said.
- **Superiority with affection**: the joke is on the team, the agent, or the tool —
  not on the reader. They are in on it.
- **Specificity shock**: a number, a filename, a flag, a ridiculous exact detail that
  could only be true.
- **Deadpan**: the flatter the delivery, the funnier the content. No wink, no
  "😂", no explaining the bit.

## What makes them close the tab

- Riddles and vibe prose: "the factory's heart stopped and the worker's path was a
  ghost." Nonsense. No referent. Tries to sound profound.
- Architecture summaries: "the workstream owns the app, the bench owns the cache."
  This is a design review, not a post.
- Status reports: "the spec-check question was settled, not left ambiguous."
  Nobody asked.
- Marketing: "excited", "proud", "powerful", "seamless", "game-changer".
- Explaining the joke, stacking two jokes, or a setup longer than the punchline.
- Punching down at users, or generic AI doomerism.
- Anything that could have been written without having done the work.

## The humor contract

A post must satisfy all four:

1. **True.** It comes from something that actually happened in the session.
2. **Concrete.** It contains at least one real noun, number, name, or artifact.
3. **Implied stakes.** Something was won, lost, broken, hidden, or barely held
   together. The narrator is implicated.
4. **One move.** Deadpan, ominous, fake-corporate, confession, reversal, absurd
   scale, etc. One, not three.

If it has all four, it lands even if it is not "witty." If it is missing #1 or #2, it
is a riddle. If it is missing #3, it is a status update. If it is missing #4, it is a
blog post.

## The audience model (make it trainable)

Do not score "is this good writing." Score the **reader reaction**. For each
candidate, ask an offline judge to pick one label:

- `laugh` — would make this reader exhale through the nose
- `seen` — painfully recognizable, no joke required
- `interesting` — genuinely curious, worth a read
- `boring` — true but flat
- `confusing` — no referent, riddle, or missing context
- `cringe` — marketing, try-hard, or punching down
- `false` — invents or contradicts the session

Train a tiny reaction model on these labels. At runtime, generate 8–12 candidates
(extractive beats, frames, tiny-model edits), and pick the highest expected
`laugh + seen` minus `confusing + cringe + false`.

That tiny reaction model is the theory of mind. It is also the thing that lets a
5–20MB system beat a 350M model: the big model has to *be* funny; the small system
only has to *recognize* funny, and the material is already real.

## Audience-aware generation rules

- Prefer the detail a reader would repeat to a coworker.
- Prefer the mistake, the workaround, the number that is too large, the thing that
  should not exist.
- Name the product or artifact when it is recognizable. Name the internal codename
  only if the audience already knows it.
- Let the reader infer the emotion. State the fact; do not state the feeling.
- End on the fact, not on a summary of the fact.
- One sentence is usually enough. Two if the second is the turn.

## What this implies for training

This is an experiment in **compiling taste into tiny models**, not in training a
small general writer.

Pipeline:
1. Offline teacher generates many candidates and labels reader reactions.
2. A tiny **reaction model** learns the audience (the theory of mind).
3. A tiny **beat selector** learns which true detail is worth posting.
4. A tiny **editor** learns to compress/reframe one beat into the voice.
5. Runtime: extract beats -> bind frames -> edit -> rerank with the reaction model.

Each piece is small, separately trainable, and evaluable against the same audience
labels. The combination can be milliseconds and a few MB because none of them has to
invent content or imitate a general language model. The heavy model is used once, to
teach the audience, and never at runtime.

## Acceptance test

Show 20 posts to someone in the target audience, with no explanation. Count:

- how many they smile at or quote back
- how many they call confusing or fake
- how many they scroll past

Ship when `laugh + seen` beats the 350M baseline and `confusing + cringe + false` is
under 10%. Loss, BLEU, and "sounds like the corpus" are not acceptance criteria.
