// Extract the full Anomaly tweet corpus into a plain newline-separated text file
// for the Blood trainer. Every unique tweet from anomaly-tweets.jsonl is kept.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "..");
const source = join(root, "corpus", "anomaly-tweets.jsonl");
const outDir = join(import.meta.dir, "data");
const out = join(outDir, "tweets.txt");

const rows = readFileSync(source, "utf8")
  .split("\n")
  .filter((line) => line.trim().length > 0)
  .map((line) => JSON.parse(line));

const seen = new Set();
const tweets = [];
for (const row of rows) {
  const text = String(row.text ?? "").replace(/\s+/g, " ").trim();
  if (!text || seen.has(text)) continue;
  seen.add(text);
  tweets.push(text);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(out, `${tweets.join("\n")}\n`);
console.log(`wrote ${tweets.length} tweets (${Buffer.byteLength(tweets.join("\n"))} bytes) -> ${out}`);
