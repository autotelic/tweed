# Humor moves: the comedic grammar of the feed

The target is not "a summary of the session." It is a post that is **funny to read**.
The corpus has a small set of repeatable comedic moves. Most good posts are one
literal, specific fact plus one move. The move supplies the attitude; the fact
supplies the credibility.

A useful generator therefore does not need to be a great writer. It needs to pick a
move that fits the fact and land it in one or two sentences.

## The moves

### 1. Deadpan understatement
Say the alarming thing in the flattest possible register.
- `closed some small reported issues with openmono`
- `went through a bunch of focus ring fixes in opencode desktop`
- `worked on some tiny ux improvements for subagents in the tui yesterday`

### 2. Ominous foreshadowing
Treat ordinary code as a horror film.
- `there will be blood (in this repo soon)`
- `Cannot stop I’m addicted to blood and also made a vocoder thingie`
- `it's a blood vessel`

### 3. Fake corporate / fake partnership
Use press-release language for something absurd or internal.
- `expanding our partnership with Lockheed Martin`
- `we do this to interns who build factories`
- `we're giving away even more money`
- `attention. we are attention whores / give us attention and we’ll give you cool software / got it?`

### 4. Self-incrimination
Confess the embarrassing thing as if it were a finding.
- `i got exposed`
- `Turns out the main mistake I made was having "be proactive" in my agent persona.`
- `in the time it took you to ask for a skill file you could have asked your agent how to do it`
- `i asked opencode to record this video in the background and it just booted up desktop and mobile and did it... crazy work`

### 5. Anthropomorphism / tool has a life
The tool wants things, suffers, or takes over.
- `opencode is starting to order parts for me. we'll see if this works`
- `models are pleased`
- `Give these latest models access to all the stuff, logs, metrics, GitHub, etc, watch them hum!`
- `I get stressed about all the work my agents have to do.`

### 6. Absurd scale
A number or quantity that is obviously too much, delivered straight.
- `astra please run like 300 rust builds at once my hands are cold`
- `guy calls with pocket twos / he has a 4.5% chance of winning`
- `the total cost of a deepseek agent swarm is less than a dollar. insane value`

### 7. The reversal
State the opposite of the expected framing.
- `LLMs don't understand the value of time.`
- `the harness only exists to make up for current model gaps`
- `the response "everyone just doesn't use it right" is a stronger negative signal of the tool than of the users...`
- `sometime in the last 3 years, you wrote your last line of code by hand / You just didn't know`

### 8. Anti-marketing
Refuse to sell. Describe the product as a pathology.
- `opencode addiction is real, it will have you skipping on sleep`
- `I get an adrenaline rush when online shopping, I won’t let my agent rob me from that experience`
- `"what's the prompt" is the new "what do you use for state management?"`

### 9. The mundane made mythical
Describe a boring engineering detail with epic stakes.
- `Gemini 4 hydrogen is breathlessly describing a mundane font debugging session as a monumental scientific breakthrough`
- `designing opencode with opencode / and yes i'm totally cheating with opacity`
- `Rebuild the web with console.log!`

### 10. The mock interview / dialogue
Two lines, straight man and punchline.
- `“Do you guys have a software factory?” / me: “yes, opencode” / sales is easy`
- `"what's the prompt" is the new "what do you use for state management?"`
- `so this is how I check in on my agents now. Moooaaar bloooom!`

### 11. The specific object
Name the exact file, number, flag, or body part. Specificity is the joke.
- `added the device toolbar to the in-app browser 📱`
- `Removing "thinking traces" from the prompt and we're all good.`
- `"mistakenly" used the phrase "sessions thinking traces" to describe something. blocked.`
- `grep found it on line 2: the token is TOKEN_BLOOD_42. not subtle.`

### 12. The tired operator
The human is the punchline: exhausted, compromised, or overinvested.
- `a few drinks in and the team thinks it can build a model / what a bunch of idiots`
- `When your team works 60–80-hour weeks, the prospect of a slow-paced weekend can feel strangely unsettling.`
- `It has been a long and boring day at work`

### 13. The fake milestone
Announce something trivial as a launch.
- `/goal is finally in / enjoy`
- `Welcome to OpenCode, Inkling 2 Small 🤝 / Free for a limited time.`
- `i'm making hex models faster to download`

### 14. The quiet threat
A sentence that sounds fine and then isn't.
- `there will be blood (in this repo soon)`
- `tear those test apart and make them shed a tear`
- `we are going to make you ask this question about a lot of software`

### 15. The accidental confession
The bug, the mistake, or the workaround is funnier than the fix.
- `Careful — that wrapper write followed the symlink and clobbered the bgrep/bfd targets.`
- `"mistakenly" used the phrase ... blocked.`
- `tbh happend to icons in codex`

## What the good ones share

1. **One concrete noun.** A file, a number, a flag, a repo, a model, a body part.
2. **One move.** Not three jokes stacked.
3. **No explanation of the joke.** The reader supplies the frame.
4. **Short.** Usually one sentence, often under 120 characters.
5. **Lowercase and unpunctuated** unless the punctuation is the joke.
6. **No marketing words.** No "excited", "proud", "thrilled", "game-changer".
7. **The stakes are personal.** The narrator is implicated, tired, or amused.

## Anti-patterns (instant reject)

- Status report: "the spec-check question was settled, not left ambiguous"
- Explaining the architecture: "the workstream owns the app, the bench owns the cache"
- Generic LLM poetry: "the factory's heart stopped, and the worker's path was just a ghost"
- Any code, SQL, file path, command, URL, or raw error text
- More than two sentences
- A joke with no specific noun
- Hashtags, emoji spam, engagement bait
- "just", "simply", "seamless", "powerful", "revolutionary"

## Generator recipe

1. Extract the fact: what changed, what broke, what number, what was found, what the
   agent did, what the human did.
2. Pick 2–4 moves that fit the fact. Prefer a move the fact can support literally.
3. Write one candidate per move, one sentence each, with the concrete noun intact.
4. Reject any candidate that explains itself or stacks two moves.
5. Rank by: specific noun present, move recognizable, no explanation, shortness,
   and whether the narrator is implicated.
6. Keep the top one. If none pass, return the sharpest literal line rather than a
   generic summary.

## Ranking prompt (for an offline judge)

> You are choosing the funniest post for a timeline read by people who build coding
> agents. Pick the one that is specific, deadpan, and a little subversive. Reject
> status reports, architecture explanations, generic LLM prose, and anything that
> explains its own joke. Prefer one concrete noun and one comedic move. Return only
> the index.

The judge should be given 5–8 candidates for the same fact, shuffled, with no
knowledge of which model wrote them.
