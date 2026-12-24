// One-shot snippet regenerator (AP9 honesty sweep).
//
// For every snippet-registry entry whose sourceLabel claims "Current
// implementation", re-quote the snippet file VERBATIM from its source file:
// each block (split at standalone "..." lines) is located in the source by
// matching trimmed first/last lines, and the source lines (with their real
// indentation) replace the block. Meta header comments ("// Excerpt of ...",
// "// apps/...") are dropped because they do not exist in the source.
//
// Usage: node scripts/regenerate-snippets.mjs [--dry]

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
  const last = blockLines[blockLines.length - 1].trim();

  for (let i = fromIndex; i < sourceLines.length; i += 1) {
    if (sourceLines[i].trim() !== first) continue;
    for (let end = i; end < sourceLines.length; end += 1) {
      if (sourceLines[end].trim() !== last) continue;
      if (end - i + 1 < blockLines.length - 6 || end - i + 1 > blockLines.length + 60) continue;
      return [i, end];
    }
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
