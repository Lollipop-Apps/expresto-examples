import { access } from "node:fs/promises";

const requiredPaths = [
  ".editorconfig",
  ".nvmrc",
  "package.json",
  "roadmap.md",
  "tsconfig.base.json",
  "docs/ap1-foundation.md",
  "docs/ap2-bootstrap.md",
  "docs/ap3-auth-flow.md",
  "docs/ap4-frontend-navigation.md",
  "apps/server/package.json",
  "apps/server/tsconfig.json",
  "apps/server/config/middleware.config.json",
  "apps/server/src",
  "apps/web/package.json",
  "apps/web/tsconfig.json",
  "apps/web/vite.config.ts",
  "apps/web/src",
  "content/features/navigation.json",
  "content/features",
  "content/snippets",
  "content/preview",
  "content/preview/auth-session.json",
  "content/preview/bootstrap.json",
  "preview/README.md",
  "scripts/prepare-preview-dir.mjs"
];

const missing = [];

for (const path of requiredPaths) {
  try {
    await access(path);
  } catch {
    missing.push(path);
  }
}

if (missing.length > 0) {
  console.error("AP1 foundation check failed. Missing paths:");
  for (const path of missing) {
    console.error(`- ${path}`);
  }
  process.exit(1);
}

console.log("Repository structure looks good.");

// ---------------------------------------------------------------------------
// Snippet honesty gate (F21 + Giovanni N1R2).
//
// 1. Every snippet entry's filePath must exist in this repository.
// 2. Every snippet whose sourceLabel claims "Current implementation" must
//    appear verbatim in that file: the snippet is split at standalone "..."
//    elision markers and each block must occur contiguously, in source
//    order. This catches drifted excerpts automatically.
// 3. Every docsReference() URL in page-content.ts must point at a document
//    that exists in the framework checkout (sibling ../expresto by default,
//    override with EXPRESTO_FRAMEWORK_DOCS). A missing checkout is a warning
//    so offline clones without the sibling repo still pass.
// ---------------------------------------------------------------------------

import { readFile } from "node:fs/promises";
import path from "node:path";

const repositoryRoot = path.resolve(import.meta.dirname, "..");
const snippetProblems = [];

function parseRegistry(text) {
  const imports = new Map();
  for (const match of text.matchAll(/import\s+(\w+)\s+from\s+"\.\/([^"]+)\?raw";/g)) {
    imports.set(match[1], path.join(repositoryRoot, "content/snippets", match[2]));
  }

  const entries = [];
  for (const match of text.matchAll(/^ {2}"([\w.\-]+)": \{([\s\S]*?)\n {2}\},$/gm)) {
    const [, snippetId, body] = match;
    const filePath = body.match(/filePath:\s*"([^"]+)"/)?.[1];
    const sourceLabel = body.match(/sourceLabel:\s*"([^"]+)"/)?.[1];
    const codeVar = body.match(/code:\s*(\w+)\.trim\(\)/)?.[1];
    entries.push({ snippetId, filePath, sourceLabel, snippetPath: codeVar ? imports.get(codeVar) : undefined });
  }

  return entries;
}

function blocksOf(snippetText) {
  const blocks = [];
  let current = [];
  for (const line of snippetText.split("\n")) {
    if (/^\.\.\.\s*$/.test(line)) {
      blocks.push(current);
      current = [];
    } else {
      current.push(line);
    }
  }
  blocks.push(current);

  return blocks
    .map(block => block.join("\n").trim())
    .filter(block => block.length > 0);
}

const registryText = await readFile(path.join(repositoryRoot, "content/snippets/snippet-registry.ts"), "utf8");
const registryEntries = parseRegistry(registryText);

if (registryEntries.length === 0) {
  snippetProblems.push("snippet-registry.ts: no entries parsed - the check regex no longer matches the registry format");
}

for (const entry of registryEntries) {
  if (!entry.filePath) {
    snippetProblems.push(`${entry.snippetId}: missing filePath`);
    continue;
  }

  const sourcePath = path.join(repositoryRoot, entry.filePath);
  let sourceText;
  try {
    sourceText = await readFile(sourcePath, "utf8");
  } catch {
    snippetProblems.push(`${entry.snippetId}: filePath does not exist: ${entry.filePath}`);
    continue;
  }

  if (entry.sourceLabel !== "Current implementation") {
    continue;
  }

  if (!entry.snippetPath) {
    snippetProblems.push(`${entry.snippetId}: code variable is not a ./snippet import - alignment cannot be checked`);
    continue;
  }

  const snippetText = await readFile(entry.snippetPath, "utf8");
  let searchFrom = 0;
  for (const block of blocksOf(snippetText)) {
    const foundAt = sourceText.indexOf(block, searchFrom);
    if (foundAt === -1) {
      const firstLine = block.split("\n")[0].trim();
      snippetProblems.push(
        `${entry.snippetId}: excerpt block not found in ${entry.filePath} (drift?): starts with "${firstLine}"`
      );
      break;
    }
    searchFrom = foundAt + block.length;
  }
}

const pageContentText = await readFile(path.join(repositoryRoot, "content/features/page-content.ts"), "utf8");
const docFileNames = new Set(
  [...pageContentText.matchAll(/docsReference\(\s*"[^"]*"\s*,\s*"([^"]+)"\s*\)/g)].map(match => match[1])
);
const frameworkDocs =
  process.env.EXPRESTO_FRAMEWORK_DOCS ?? path.resolve(repositoryRoot, "..", "expresto", "docs");
let docsChecked = 0;

try {
  await readFile(path.join(frameworkDocs, "public-api.md"), "utf8");
  for (const docFileName of docFileNames) {
    docsChecked += 1;
    try {
      await readFile(path.join(frameworkDocs, docFileName));
    } catch {
      snippetProblems.push(`page-content.ts: docsReference target missing in framework checkout: docs/${docFileName}`);
    }
  }
} catch {
  console.warn(`check-structure: framework docs checkout not found at ${frameworkDocs}; reference URLs not verified`);
}

if (snippetProblems.length > 0) {
  console.error("Snippet honesty check failed:");
  for (const problem of snippetProblems) {
    console.error(`- ${problem}`);
  }
  process.exit(1);
}

console.log(
  `Snippet honesty check passed (${registryEntries.length} snippets, ` +
    `${registryEntries.filter(entry => entry.sourceLabel === "Current implementation").length} aligned against sources, ` +
    `${docsChecked} reference URLs verified).`
);
