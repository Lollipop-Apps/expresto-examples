// AP8/EX6 smoke: proves the Public API & Contracts page renders and ships.
//
// The kanban workers run headless (no browser approval), so render evidence
// comes from three layers instead:
//   1. SSR render  - the real React components (shell, template, page) render
//      to HTML through react-dom/server, asserting the reference surface,
//      the stable-vs-internal badges, the release deltas, the snippet headers,
//      and that live and preview render the identical static page.
//   2. Live server - the served bundle at http://127.0.0.1:3100/ must carry
//      the page strings (navigation content ships through navigation.json).
//   3. Committed preview - preview/index.html must reference a bundle that
//      carries the same page strings.
//
// Usage: node scripts/smoke-public-api.mjs [baseUrl]

import { build } from "esbuild";
import { mkdtempSync } from "node:fs";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const baseUrl = process.argv[2] ?? "http://127.0.0.1:3100";

const failures = [];

function check(label, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` (${detail})` : ""}`);
  if (!ok) {
    failures.push(label);
  }
}

// --- Layer 1: server-side render of the real components ---------------------

const rawPlugin = {
  name: "raw-imports",
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, args => ({
      path: path.resolve(args.resolveDir, args.path.replace(/\?raw$/, "")),
      namespace: "raw-file"
    }));
    build.onLoad({ filter: /.*/, namespace: "raw-file" }, async args => ({
      contents: `export default ${JSON.stringify(await readFile(args.path, "utf8"))};`,
      loader: "js"
    }));
  }
};

const outfile = path.join(mkdtempSync(path.join(os.tmpdir(), "ex6-ssr-")), "render.mjs");

await build({
  absWorkingDir: repoRoot,
  bundle: true,
  define: {
    // Decision (t_591d447c): emulate the Vite contract in the harness, do
    // not relax the product source. Vite defines `import.meta.env` in every
    // real build, so a smoke that bundles the same sources with esbuild must
    // provide it too. Rewriting it to the mutable global `__SMOKE_ENV__`
    // (created and flipped per render by scripts/fixtures/window-shim.ts)
    // keeps live and preview as two real, mode-distinct renders.
    //
    // The rejected alternative - making preview-mode.ts read
    // import.meta.env?.MODE - would silently classify a bundle built without
    // the env as LIVE, which is exactly the failure mode F18 ("build-time
    // preview mode", 1635d6b) introduced MODE to eliminate. preview-mode.ts
    // stays strict: a harness that forgets the env must crash loudly.
    "import.meta.env": "__SMOKE_ENV__"
  },
  entryPoints: [path.join(repoRoot, "scripts/fixtures/public-api-ssr-entry.tsx")],
  format: "esm",
  jsx: "automatic",
  logLevel: "silent",
  outfile,
  banner: {
    // Bundling CJS react-dom/server into ESM needs a real require for the
    // node builtins it pulls in (util, stream, ...).
    js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);"
  },
  platform: "node",
  plugins: [rawPlugin],
  target: "node20"
});

const { renderPublicApiSurface, publicApiGroups } = await import(pathToFileURL(outfile).href);
const rendered = renderPublicApiSurface();

const surfaceMarkers = [
  "Surface as of",
  // SSR splits adjacent JSX text with comment separators, so check the parts.
  "expresto-server@",
  "1.4.0",
  "names stable",
  "What changed since 1.0.0-beta",
  "provider_error leader-lock handling",
  "websocket.enabled is not supported with cluster.enabled"
];

for (const marker of surfaceMarkers) {
  check(`page renders: ${marker}`, rendered.demo.includes(marker));
}

// The header must pin the stable 1.4.0, not the superseded prerelease.
// "1.4.0" alone is a substring of "1.4.0-beta", so guard the header position
// explicitly; the release-delta rows may still name 1.4.0-beta historically.
check(
  "surface header pins stable 1.4.0, not the prerelease",
  !/expresto-server@(?:<!-- -->|\s)*1\.4\.0-beta/.test(rendered.demo)
);

// EX6R N2: per-entry markup assertions instead of representative-line
// substrings. Renaming an export (initConfig -> initConfigTAMPERED) or
// flipping a badge class without a data change must fail the gate, so every
// entry is pinned as `<code>name</code> <badge> <kind>` in the rendered HTML.
const STATUS_BADGE = {
  contract: { className: "feature-badge feature-badge--muted", label: "runtime contract" },
  pending: { className: "feature-badge feature-badge--danger", label: "pending publish" },
  stable: { className: "feature-badge", label: "stable" },
  undocumented: { className: "feature-badge feature-badge--muted", label: "artifact-only" }
};

const escapeRe = value => value.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
const markupDrift = [];
let pinnedEntries = 0;

for (const group of publicApiGroups) {
  for (const entry of group.entries) {
    const badge = STATUS_BADGE[entry.status];
    const expected = new RegExp(
      `<code>${escapeRe(entry.name)}</code>(?:<!-- -->|\\s)*` +
        `<span class="${escapeRe(badge.className)}">${escapeRe(badge.label)}</span>(?:<!-- -->|\\s)*` +
        `<span class="feature-badge feature-badge--muted">${escapeRe(entry.kind)}</span>`
    );

    pinnedEntries += 1;

    if (!expected.test(rendered.demo)) {
      markupDrift.push(`${group.title}/${entry.name} (${entry.status})`);
    }
  }
}

check(
  "every surface entry pinned in markup (name+badge+kind, EX6R N2)",
  markupDrift.length === 0 && pinnedEntries > 60,
  `${pinnedEntries - markupDrift.length}/${pinnedEntries} pinned${markupDrift.length ? `; drift: ${markupDrift.slice(0, 4).join(", ")}` : ""}`
);

check(
  "page renders every export group",
  ["Runtime bootstrap", "Hooks", "Events", "Services", "Plugins", "Errors", "JWT helpers", "Logging &amp; request context", "Config &amp; authoring types"].every(group => rendered.demo.includes(group))
);

const snippetHeaders = [
  "apps/server/src/controllers/system.controller.ts",
  "apps/server/src/jobs/clockDemo.job.ts",
  "apps/server/src/lib/core-feature-demo.ts",
  "apps/server/src/plugins/plugin-demo.plugin.ts"
];

for (const header of snippetHeaders) {
  check(`template shows snippet source: ${header}`, rendered.template.includes(header));
}

check("template renders copy buttons", (rendered.template.match(/Copy code/g) ?? []).length >= 5,
  `${(rendered.template.match(/Copy code/g) ?? []).length} buttons`);
check("snippet code is real", rendered.template.includes("getCoreFeatureRuntime().config.controllersPath"));
check("plugin snippet carries the plugin contract", rendered.template.includes("registerService"));

check("shell navigation lists the page", rendered.shell.includes("Public API &amp; Contracts"));
check("shell marks it implemented", /Implemented/i.test(rendered.shell));
check("old planned stub is gone", !rendered.shell.includes("Public API page is planned"));
check("live and preview render identical static content", rendered.demoLive === rendered.demoPreview);

// --- Layer 2: live server bundle --------------------------------------------

// The demo runtime serves the built app at /index.html (root / stays 404).
const pageHtml = await (await fetch(`${baseUrl}/index.html`)).text();
const liveAsset = pageHtml.match(/\/assets\/index-[^"']+\.js/)?.[0];
check("live index references a hashed bundle", Boolean(liveAsset), liveAsset ?? "no asset");

if (liveAsset) {
  const liveBundle = await (await fetch(`${baseUrl}${liveAsset}`)).text();
  check("live bundle carries the reference surface",
    liveBundle.includes("Surface as of") && liveBundle.includes("artifact-only"));
  check("live bundle carries the release deltas",
    liveBundle.includes("What changed since 1.0.0-beta"));
}

const healthResponse = await fetch(`${baseUrl}/api/system/health`);
check("live runtime healthy", healthResponse.ok, `HTTP ${healthResponse.status}`);

// --- Layer 3: committed preview bundle ---------------------------------------

const previewRoot = path.join(repoRoot, "preview");
const previewHtml = await readFile(path.join(previewRoot, "index.html"), "utf8");
const previewAsset = previewHtml.match(/\.\/assets\/index-[^"']+\.js/)?.[0];
check("preview index references a hashed bundle", Boolean(previewAsset), previewAsset ?? "no asset");

if (previewAsset) {
  const previewBundle = await readFile(path.join(previewRoot, previewAsset.replace(/^\.\//, "")), "utf8");
  check("preview bundle carries the reference surface",
    previewBundle.includes("Surface as of") && previewBundle.includes("artifact-only"));
  check("preview bundle carries the authoring snippet headers",
    previewBundle.includes("apps/server/src/jobs/clockDemo.job.ts"));
}

console.log(failures.length === 0 ? "\nPublic API page smoke: ALL CHECKS PASSED" : `\nPublic API page smoke: ${failures.length} FAILURES`);
process.exit(failures.length === 0 ? 0 : 1);
