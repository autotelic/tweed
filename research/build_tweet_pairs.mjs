import { readFileSync, writeFileSync } from "node:fs";

const key = process.env.OC_KEY;
if (!key) throw new Error("OC_KEY is required");

const rows = readFileSync("research/corpus/anomaly-tweets.jsonl", "utf8")
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));

const system = `For each tweet, write a neutral 8-15 word gist of its actual topic or point. No style, no jokes, no hashtags, no emoji. The gist is the input another writer will turn back into a post, so it must contain the specific subject and opinion, not the phrasing. Return strict JSON: {"gists":[{"i":0,"gist":"..."}]}`;

const pairs = [];
for (let start = 0; start < rows.length; start += 10) {
  const batch = rows.slice(start, start + 10);
  const body = {
    model: "deepseek-v4.1-flash",
    messages: [
      { role: "system", content: system },
      { role: "user", content: JSON.stringify(batch.map((row, index) => ({ i: start + index, text: row.text }))) },
    ],
    max_tokens: 5000,
    temperature: 0.4,
  };
  const response = await fetch("https://opencode.ai/inference/go/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "x-opencode-session": `tweed-pairs-${Date.now()}`,
    },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(json).slice(0, 500));
  const content = json.choices?.[0]?.message?.content ?? "";
  const first = content.indexOf("{");
  const last = content.lastIndexOf("}");
  const parsed = JSON.parse(content.slice(first, last + 1));
  for (const row of parsed.gists) {
    const source = rows[row.i];
    if (!source || !row.gist) continue;
    pairs.push({ gist: row.gist.trim(), tweet: source.text, handle: source.handle });
  }
  console.log("batch", start, "->", pairs.length);
  await new Promise((resolve) => setTimeout(resolve, 1200));
}

writeFileSync(
  "research/corpus/tweet-pairs.jsonl",
  pairs.map((pair) => JSON.stringify(pair)).join("\n") + "\n",
);
console.log("pairs", pairs.length);
