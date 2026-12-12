import { readFileSync, writeFileSync } from "node:fs";

const key = process.env.OC_KEY;
if (!key) throw new Error("OC_KEY is required");

const rows = readFileSync("research/corpus/anomaly-tweets.jsonl", "utf8")
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));

const system = `For each tweet, write an 8-18 word "spark": a rough note that carries the tweet's actual point and attitude. It is what the writer scribbles before turning it into the post. Keep the specific detail, number, or joke. Do not copy the tweet's full phrasing. No hashtags, no emoji, no quotes. Return strict JSON: {"sparks":[{"i":0,"spark":"..."}]}`;

const pairs = [];
let failures = 0;
for (let start = 0; start < rows.length; start += 10) {
  const batch = rows.slice(start, start + 10);
  const body = {
    model: "deepseek-v4.1-flash",
    messages: [
      { role: "system", content: system },
      { role: "user", content: JSON.stringify(batch.map((row, index) => ({ i: start + index, text: row.text }))) },
    ],
    max_tokens: 5000,
    temperature: 0.8,
  };
  try {
    const response = await fetch("https://opencode.ai/inference/go/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "x-opencode-session": `tweed-sparks-${Date.now()}`,
      },
      body: JSON.stringify(body),
    });
    const json = await response.json();
    if (!response.ok) throw new Error(JSON.stringify(json).slice(0, 300));
    const content = json.choices?.[0]?.message?.content ?? "";
    const first = content.indexOf("{");
    const last = content.lastIndexOf("}");
    const parsed = JSON.parse(content.slice(first, last + 1));
    for (const row of parsed.sparks) {
      const source = rows[row.i];
      if (!source || !row.spark) continue;
      pairs.push({ spark: row.spark.trim(), tweet: source.text, handle: source.handle });
    }
  } catch (error) {
    failures += 1;
    console.log("batch", start, "failed", String(error).slice(0, 120));
  }
  console.log("batch", start, "->", pairs.length);
  await new Promise((resolve) => setTimeout(resolve, 1200));
}

writeFileSync(
  "research/corpus/spark-pairs.jsonl",
  pairs.map((pair) => JSON.stringify(pair)).join("\n") + "\n",
);
console.log("pairs", pairs.length, "failures", failures);
