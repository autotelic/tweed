# Frame bank (seed)

A frame is a real comedic shape from the corpus with typed slots. Humor lives in the
frame; the session supplies the nouns. Generation = bind facts to frames, then rank.

Slot types:
- `thing` — a concrete noun phrase: feature, file, model, table, endpoint, concept
- `action` — past-tense verb phrase: what the agent did
- `place` — repo, branch, prod, main, the table, the sandbox
- `number` — a count, size, duration, percentage
- `agent` — the agent/tool/persona
- `person` — a human on the team
- `adj` — a flat adjective: small, tiny, boring, stupid, haunted
- `outcome` — what happened, stated plainly

Each line: `id | move | template | slots | source example`

---

## Deadpan

- `small-issues` | deadpan | `closed some {adj} reported issues with {thing}` | adj, thing | closed some small reported issues with openmono
- `tiny-ux` | deadpan | `worked on some {adj} ux improvements for {thing} yesterday` | adj, thing | worked on some tiny ux improvements for subagents in the tui yesterday
- `focus-rings` | deadpan | `went through a bunch of {thing} fixes in {place}` | thing, place | went through a bunch of focus ring fixes in opencode desktop
- `shipped-one` | deadpan | `shipped {thing}. it was {outcome}.` | thing, outcome | (constructed)
- `took-longer` | deadpan | `{thing} took {number} hours. the fix was one line.` | thing, number | (constructed)

## Ominous

- `blood-place` | ominous | `there will be {thing} (in this {place} soon)` | thing, place | there will be blood (in this repo soon)
- `vessel` | ominous | `it's a {thing}` | thing | it's a blood vessel
- `addicted` | ominous | `cannot stop. i'm addicted to {thing} and also made a {thing2}` | thing, thing2 | Cannot stop I’m addicted to blood and also made a vocoder thingie
- `haunted` | ominous | `the {place} is {adj} now` | place, adj | (constructed)
- `something-watching` | ominous | `{agent} is {action} and i don't like it` | agent, action | (constructed)

## Fake corporate

- `partnership` | corporate | `expanding our partnership with {thing}` | thing | expanding our partnership with Lockheed Martin
- `interns` | corporate | `we do this to {person}s who {action}` | person, action | we do this to interns who build factories
- `giveaway` | corporate | `we're giving away even more {thing}` | thing | we're giving away even more money
- `attention` | corporate | `attention. we are {thing} whores. give us attention and we'll give you {thing2}. got it?` | thing, thing2 | attention. we are attention whores / give us attention and we’ll give you cool software / got it?
- `press-release` | corporate | `introducing {thing}: {outcome}` | thing, outcome | (constructed)

## Self-incrimination

- `exposed` | confession | `i got {action}` | action | i got exposed
- `persona-mistake` | confession | `turns out the main mistake was putting "{thing}" in my agent persona` | thing | Turns out the main mistake I made was having "be proactive" in my agent persona.
- `could-have` | confession | `in the time it took you to {action}, you could have asked your agent to {action2}` | action, action2 | in the time it took you to ask for a skill file you could have asked your agent how to do it
- `just-did-it` | confession | `i asked {agent} to {action} and it just {action2}... crazy work` | agent, action, action2 | i asked opencode to record this video in the background and it just booted up desktop and mobile and did it... crazy work
- `wrong-thing` | confession | `the bug was {thing}. the fix was {thing2}.` | thing, thing2 | (constructed)

## Anthropomorphism

- `order-parts` | anthropo | `{agent} is starting to {action} for me. we'll see if this works` | agent, action | opencode is starting to order parts for me. we'll see if this works
- `pleased` | anthropo | `{agent}s are pleased` | agent | models are pleased
- `give-access` | anthropo | `give {agent} access to {thing}, watch it {action}` | agent, thing, action | Give these latest models access to all the stuff, logs, metrics, GitHub, etc, watch them hum!
- `stressed` | anthropo | `i get stressed about all the {thing} my agents have to do` | thing | I get stressed about all the work my agents have to do.
- `negotiating` | anthropo | `the {thing} is starting to negotiate with me` | thing | (constructed)

## Absurd scale

- `run-builds` | scale | `{agent} please run like {number} {thing} at once, my hands are cold` | agent, number, thing | astra please run like 300 rust builds at once my hands are cold
- `cheap-swarm` | scale | `the total cost of a {thing} swarm is less than {number}. insane value` | thing, number | the total cost of a deepseek agent swarm is less than a dollar. insane value
- `percent` | scale | `{number}% of the time it works every time` | number | (constructed)
- `tokens` | scale | `{number} tokens later, {outcome}` | number, outcome | (constructed)

## Reversal

- `time` | reversal | `{agent} don't understand the value of {thing}` | agent, thing | LLMs don't understand the value of time.
- `harness` | reversal | `the {thing} only exists to make up for {thing2}` | thing, thing2 | the harness only exists to make up for current model gaps
- `everyone-else` | reversal | `the response "{thing}" is a stronger negative signal of {thing2} than of {person}` | thing, thing2, person | the response "everyone just doesn't use it right" is a stronger negative signal of the tool than of the users...
- `last-line` | reversal | `sometime in the last {number} years, you {action} for the last time. you just didn't know` | number, action | sometime in the last 3 years, you wrote your last line of code by hand / You just didn't know

## Anti-marketing

- `addiction` | anti | `{thing} addiction is real. it will have you {action}` | thing, action | opencode addiction is real, it will have you skipping on sleep
- `rob-me` | anti | `i get an adrenaline rush when {action}, i won't let my agent rob me of that` | action | I get an adrenaline rush when online shopping, I won’t let my agent rob me from that experience
- `new-what` | anti | `"{thing}" is the new "{thing2}"` | thing, thing2 | "what's the prompt" is the new "what do you use for state management?"
- `no-sell` | anti | `we are not selling {thing}. we are {action}.` | thing, action | (constructed)

## Mundane mythical

- `breakthrough` | mythical | `{agent} is breathlessly describing a mundane {thing} session as a monumental scientific breakthrough` | agent, thing | Gemini 4 hydrogen is breathlessly describing a mundane font debugging session as a monumental scientific breakthrough
- `cheating` | mythical | `designing {thing} with {thing2}. and yes i'm totally cheating with {adj}` | thing, thing2, adj | designing opencode with opencode / and yes i'm totally cheating with opacity
- `rebuild` | mythical | `rebuild the {thing} with {thing2}!` | thing, thing2 | Rebuild the web with console.log!
- `epic` | mythical | `the {thing} is a {adj} achievement in {thing2}` | thing, adj, thing2 | (constructed)

## Dialogue

- `software-factory` | dialogue | `"{thing}?" / me: "yes, {place}" / sales is easy` | thing, place | “Do you guys have a software factory?” / me: “yes, opencode” / sales is easy
- `check-in` | dialogue | `so this is how i check in on my {thing} now. {action}` | thing, action | So this is how I check in on my agents now. Moooaaar bloooom!
- `two-lines` | dialogue | `{person}: "{thing}" / me: {outcome}` | person, thing, outcome | (constructed)

## Specific object

- `device-toolbar` | object | `added the {thing} to the {place}` | thing, place | added the device toolbar to the in-app browser
- `thinking-traces` | object | `removing "{thing}" from the {thing2} and we're all good` | thing, thing2 | Removing "thinking traces" from the prompt and we're all good.
- `blocked-word` | object | `"mistakenly" used the phrase "{thing}" to describe something. blocked.` | thing | "mistakenly" used the phrase "sessions thinking traces" to describe something. blocked.
- `line-two` | object | `grep found it on line {number}: the {thing} is {thing2}. not subtle.` | number, thing, thing2 | grep found it on line 2: the token is TOKEN_BLOOD_42. not subtle.

## Tired operator

- `drinks` | tired | `a few drinks in and the team thinks it can {action}. what a bunch of idiots` | action | a few drinks in and the team thinks it can build a model / what a bunch of idiots
- `weeks` | tired | `when your team works {number}-hour weeks, a slow weekend feels {adj}` | number, adj | When your team works 60–80-hour weeks, the prospect of a slow-paced weekend can feel strangely unsettling.
- `long-day` | tired | `it has been a long and {adj} day at {place}` | adj, place | It has been a long and boring day at work
- `my-thumb` | tired | `my {thing} is so happy` | thing | My thumb is so happy.

## Fake milestone

- `finally-in` | milestone | `{thing} is finally in. enjoy` | thing | /goal is finally in / enjoy
- `welcome` | milestone | `welcome to {place}, {thing}. free for a limited time.` | place, thing | Welcome to OpenCode, Inkling 2 Small 🤝 / Free for a limited time.
- `faster-download` | milestone | `i'm making {thing} faster to download` | thing | i'm making hex models faster to download

## Quiet threat

- `tear-tests` | threat | `tear those {thing} apart and make them shed a tear` | thing | tear those test apart and make them shed a tear
- `make-you-ask` | threat | `we are going to make you ask this question about a lot of {thing}` | thing | we are going to make you ask this question about a lot of software
- `missing-check` | threat | `we removed the {thing}, not the {thing2}` | thing, thing2 | (constructed from "731 removed the entry point, not the check")
- `no-poller` | threat | `no {thing}, no {thing2}, no {thing3}. just a {thing4} that never ran` | thing, thing2, thing3, thing4 | no poller, no worker, no daemon — just a lock that never ran

## Accidental confession

- `symlink` | accident | `careful, the {thing} followed the symlink and clobbered {thing2}` | thing, thing2 | Careful — that wrapper write followed the symlink and clobbered the bgrep/bfd targets.
- `typo` | accident | `tbh happened to {thing} in {place}` | thing, place | tbh happend to icons in codex
- `worked-once` | accident | `it worked once, which is worse than never` | — | (constructed)
- `not-subtle` | accident | `found the {thing} in {place}. it's {thing2}. that's not a mistake, that's a clue` | thing, place, thing2 | found the token in needle.txt. it's TOKEN_BLOOD_42. that's not a mistake, that's a clue.

---

## Binding rules

1. A frame must have all slots filled by concrete facts. No generic placeholders.
2. Prefer the frame whose slots match the fact's type: counts to `number`, repos to
   `place`, tools to `agent`.
3. Reject if the bound line is longer than 220 characters or has more than two
   sentences.
4. Reject if the slot fill makes the sentence false. Faithfulness is not optional;
   the joke is allowed to exaggerate, not invent events.
5. Generate at least 6 bindings across different moves, then rank.

## Why this should beat a bigger model

- The humor is not generated; it is retrieved from real, proven tweets and
  transplanted. A 300M model has to learn the joke; the frame bank already has it.
- The vocabulary of the feed is small. A few hundred frames cover the moves.
- Runtime cost is a lookup, a substitution, and a scorer. No decode loop.
- The offline teacher is used once, at compile time, to annotate and judge. It never
  runs at runtime.
