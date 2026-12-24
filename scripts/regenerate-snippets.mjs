// One-shot snippet regenerator (AP9 honesty sweep).
//
// For every snippet-registry entry whose sourceLabel claims "Current
// implementation", re-quote the snippet file VERBATIM from its source file:
// each block (split at standalone "..." lines) is located in the source, and
// the source lines (with their real indentation) replace the block. Meta
// header comments ("// Excerpt of ...", "// apps/...") are dropped because
// they do not exist in the source.
//
// Anchoring is EXACT by design: a block matches only at a source position
// where the span has exactly the block's length and EVERY line equals the
// block line (trimmed). An earlier bug anchored only on first+last line and
// accepted a span up to 6 lines shorter, so a block ending on a generic
// token like "}" matched far too early and the rewrite silently TRUNCATED
// live demo content while reporting success (t_a86509f2, 24.12.). A block
// that cannot be anchored verbatim is now a hard failure: it is listed as
// "FAIL ...", the entry is not rewritten, and the script exits 1. Never
// reintroduce length tolerance - a shorter span means lost content.
//
// Usage: node scripts/regenerate-snippets.mjs [--dry]
// Exit code: 0 = every "Current implementation" block re-quoted verbatim,
// 1 = at least one block could not be anchored (FAIL lines on stdout).

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const dryRun = process.argv.includes("--dry");
const repositoryRoot = path.resolve(import.meta.dirname, "..");

function parseRegistry(text) {
  const imports = new Map();
  for (const match of text.matchAll(/import\s+(\w+)\s+from\s+"\.\/([^"]+)\?raw";/g)) {
    imports.set(match[1], path.join(repositoryRoot, "content/snippets", match[2]));
  }

  const entries = [];
  for (const match of text.matchAll(/^ {2}"([\w.\-]+)": \{([\s\S]*?)\n {2}\},$/gm)) {
    const [, snippetId, body] = match;
    entries.push({
      snippetId,
      filePath: body.match(/filePath:\s*"([^"]+)"/)?.[1],
      sourceLabel: body.match(/sourceLabel:\s*"([^"]+)"/)?.[1],
      snippetPath: imports.get(body.match(/code:\s*(\w+)\.trim\(\)/)?.[1])
    });
  }

  return entries;
}

function splitBlocks(lines) {
  const blocks = [];
  let current = [];
  for (const line of lines) {
    if (/^\.\.\.\s*$/.test(line)) {
      blocks.push(current);
      current = [];
    } else {
      current.push(line);
    }
  }
  blocks.push(current);
  return blocks;
}

function trimLines(lines) {
  const copy = [...lines];
  while (copy.length > 0 && copy[0].trim() === "") copy.shift();
  while (copy.length > 0 && copy[copy.length - 1].trim() === "") copy.pop();
  return copy;
}

function isMetaHeader(line) {
  return /^\/\/\s*(Excerpt of|apps\/|content\/)/.test(line.trim());
}

function findBlockRange(sourceLines, blockLines, fromIndex) {
  const first = blockLines[0].trim();
  const span = blockLines.length;

  // Exact verbatim anchor: same length AND every line equal (trimmed).
  // No length tolerance - a span shorter than the block would silently
  // truncate content, a longer one would quote lines the block never had.
  for (let i = fromIndex; i + span <= sourceLines.length; i += 1) {
    if (sourceLines[i].trim() !== first) continue;
    let matches = true;
    for (let k = 1; k < span; k += 1) {
      if (sourceLines[i + k].trim() !== blockLines[k].trim()) {
        matches = false;
        break;
      }
    }
    if (matches) return [i, i + span - 1];
  }

  return null;
}

const registryText = await readFile(path.join(repositoryRoot, "content/snippets/snippet-registry.ts"), "utf8");
const entries = parseRegistry(registryText).filter(
  entry => entry.sourceLabel === "Current implementation" && entry.snippetPath && entry.filePath
);

const failures = [];
const rewritten = [];

for (const entry of entries) {
  const sourceLines = (await readFile(path.join(repositoryRoot, entry.filePath), "utf8")).split("\n");
  const snippetLines = (await readFile(entry.snippetPath, "utf8")).split("\n");
  const blocks = splitBlocks(snippetLines)
    .map(block => {
      const copy = [...block];
      while (copy.length > 0 && (copy[0].trim().startsWith("//") || copy[0].trim() === "")) copy.shift();
      return trimLines(copy);
    })
    .filter(block => block.length > 0);

  let cursor = 0;
  let ok = true;
  const quotedBlocks = [];

  for (const block of blocks) {
    const range = findBlockRange(sourceLines, block, cursor);
    if (!range) {
      failures.push(`${entry.snippetId}: cannot anchor block starting "${block[0].trim().slice(0, 70)}" in ${entry.filePath}`);
      ok = false;
      break;
    }
    quotedBlocks.push(sourceLines.slice(range[0], range[1] + 1));
    cursor = range[1] + 1;
  }

  if (!ok) continue;

  const output = quotedBlocks.map(block => block.join("\n")).join("\n...\n") + "\n";
  rewritten.push(entry.snippetId);
  if (!dryRun) {
    await writeFile(entry.snippetPath, output, "utf8");
  }
}

console.log(`${dryRun ? "[dry] " : ""}rewritten: ${rewritten.length}/${entries.length}`);
for (const failure of failures) console.log(`FAIL ${failure}`);
if (failures.length > 0) process.exitCode = 1;
