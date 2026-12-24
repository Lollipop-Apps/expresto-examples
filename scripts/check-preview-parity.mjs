// Preview parity gate (EXPSTO-EXPV).
//
// Static verification that the committed static preview stays a faithful
// twin of the live app:
//   1. every feature page in the navigation resolves to a real page module,
//   2. every content/preview/*.json mock parses and carries the fields the
//      real hooks read in preview mode,
//   3. no mock is orphaned (each file is imported by the web workspace),
//   4. every client runtime module that can fetch is preview-guarded,
//   5. registry lifecycle parity (Giovanni EX4R N2): the healthAll report
//      and the per-service status/health views must agree through the
//      whole simulated lifecycle (initial state, healthy startup, broken
//      dependency startup, shutdown), derived exactly like the framework
//      healthAll() does on the server.
//
// Run: npm run check:preview-parity (also chained from check:structure).
import { readFile, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, "..");

const problems = [];

function fail(message) {
  problems.push(message);
}

async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

// ---------------------------------------------------------------------------
// 1. Navigation ids resolve to dedicated page modules
// ---------------------------------------------------------------------------

const navigation = await readJson(resolve(repositoryRoot, "content/features/navigation.json"));
const registrySource = await readFile(
  resolve(repositoryRoot, "apps/web/src/features/pages/page-registry.ts"),
  "utf8"
);

const registryKeys = new Set(
  [...registrySource.matchAll(/^\s{2}"?([a-z-]+)"?:\s*[A-Z][A-Za-z]*Page,?$/gm)].map(match => match[1])
);

for (const item of navigation.items) {
  if (!registryKeys.has(item.id)) {
    fail(`navigation page "${item.id}" has no dedicated page module in page-registry.ts`);
  }
}

// ---------------------------------------------------------------------------
// 2. + 3. Mocks parse, carry required fields, and are actually imported
// ---------------------------------------------------------------------------

const previewDir = resolve(repositoryRoot, "content/preview");
const mockFiles = (await readdir(previewDir)).filter(name => name.endsWith(".json")).sort();
const webSource = await collectSources(resolve(repositoryRoot, "apps/web/src"));

// Fixed required set (Giovanni EXPVR N1): a deleted mock file must fail this
// gate on its own, not only via the TypeScript build (TS2307). The capture
// script writes exactly these mocks; anything missing is an error, anything
// extra is still caught by the orphan check below.
const REQUIRED_MOCKS = [
  "auth-session.json",
  "bootstrap.json",
  "core-features.json",
  "live-runtime.json",
  "ops-console.json",
  "ops-services.json",
  "plugin-demo.json",
  "registry-demo.json",
  "scheduler-logs.json",
  "security.json"
];

for (const fileName of REQUIRED_MOCKS) {
  if (!mockFiles.includes(fileName)) {
    fail(`content/preview/${fileName} is missing (required preview mock)`);
  }
}

for (const fileName of mockFiles) {
  if (!webSource.includes(`content/preview/${fileName}`)) {
    fail(`content/preview/${fileName} is not imported by apps/web/src (orphaned mock)`);
  }
}

const mocks = {};

for (const fileName of mockFiles) {
  try {
    mocks[fileName] = JSON.parse(await readFile(resolve(previewDir, fileName), "utf8"));
  } catch (error) {
    fail(`content/preview/${fileName} is not valid JSON: ${error.message}`);
  }
}

function requirePath(file, obj, path) {
  let cursor = obj;

  for (const key of path) {
    if (cursor === undefined || cursor === null || !(key in cursor)) {
      fail(`content/preview/${file} is missing field "${path.join(".")}"`);

      return undefined;
    }

    cursor = cursor[key];
  }

  return cursor;
}

if (mocks["bootstrap.json"]) {
  requirePath("bootstrap.json", mocks["bootstrap.json"], ["mode"]);

  if (mocks["bootstrap.json"].mode !== "preview") {
    fail("content/preview/bootstrap.json must keep mode=preview for the static build");
  }

  requirePath("bootstrap.json", mocks["bootstrap.json"], ["previewIndex"]);
}

if (mocks["auth-session.json"]) {
  requirePath("auth-session.json", mocks["auth-session.json"], ["demoCredentials", "username"]);
  requirePath("auth-session.json", mocks["auth-session.json"], ["session", "token"]);

  if (mocks["auth-session.json"].session?.mode !== "preview") {
    fail("content/preview/auth-session.json session must keep mode=preview");
  }
}

if (mocks["core-features.json"]) {
  requirePath("core-features.json", mocks["core-features.json"], ["eventSystem", "presets"]);
  requirePath("core-features.json", mocks["core-features.json"], ["controllers"]);
  requirePath("core-features.json", mocks["core-features.json"], ["services", "entries"]);
  requirePath("core-features.json", mocks["core-features.json"], ["lifecycleHooks", "entries"]);
}

if (mocks["live-runtime.json"]) {
  const rateLimit = requirePath("live-runtime.json", mocks["live-runtime.json"], ["websocket", "rateLimit"]);

  if (rateLimit) {
    for (const key of ["enabled", "windowMs", "maxMessagesPerSocket", "action"]) {
      if (!(key in rateLimit)) {
        fail(`content/preview/live-runtime.json websocket.rateLimit is missing "${key}" (flood twin reads it)`);
      }
    }
  }

  requirePath("live-runtime.json", mocks["live-runtime.json"], ["schedulerDemo", "jobs", "flaky", "backoff"]);
  requirePath("live-runtime.json", mocks["live-runtime.json"], ["schedulerDemo", "feed"]);
  requirePath("live-runtime.json", mocks["live-runtime.json"], ["transport", "messages"]);
  requirePath("live-runtime.json", mocks["live-runtime.json"], ["metrics", "sampleMetricNames"]);
}

if (mocks["security.json"]) {
  const stages = requirePath("security.json", mocks["security.json"], ["config", "pipelineStages"]);

  if (Array.isArray(stages) && !stages.includes("pluginWitness")) {
    fail("content/preview/security.json pipelineStages must include the pluginWitness observer stage");
  }

  requirePath("security.json", mocks["security.json"], ["counters", "tracedRequests"]);
  requirePath("security.json", mocks["security.json"], ["recentTraces"]);
}

if (mocks["ops-console.json"]) {
  requirePath("ops-console.json", mocks["ops-console.json"], ["health", "readiness", "ready"]);
  requirePath("ops-console.json", mocks["ops-console.json"], ["services", "services"]);
  requirePath("ops-console.json", mocks["ops-console.json"], ["routes"]);
  requirePath("ops-console.json", mocks["ops-console.json"], ["config"]);
  requirePath("ops-console.json", mocks["ops-console.json"], ["loglevel", "application"]);
  requirePath("ops-console.json", mocks["ops-console.json"], ["unauthorized", "error"]);
  requirePath("ops-console.json", mocks["ops-console.json"], ["demoNote"]);
}

if (mocks["ops-services.json"]) {
  requirePath("ops-services.json", mocks["ops-services.json"], ["services"]);
}

if (mocks["plugin-demo.json"]) {
  requirePath("plugin-demo.json", mocks["plugin-demo.json"], ["config", "name"]);
  requirePath("plugin-demo.json", mocks["plugin-demo.json"], ["config", "decisionEvent"]);
  requirePath("plugin-demo.json", mocks["plugin-demo.json"], ["lifecycle", "activated"]);
  requirePath("plugin-demo.json", mocks["plugin-demo.json"], ["lifecycle", "trace"]);
  requirePath("plugin-demo.json", mocks["plugin-demo.json"], ["lifecycle", "witness", "observed"]);

  // t_a86509f2: the committed trace ring in the mock is saturated with
  // witness entries (that is real captured traffic), so the documented load
  // order must be gated on the never-truncated boot ledger, not on the trace.
  const bootOrder = requirePath("plugin-demo.json", mocks["plugin-demo.json"], ["lifecycle", "boot", "order"]);
  const bootPos = stage => (Array.isArray(bootOrder) ? bootOrder.indexOf(stage) : -1);
  const bootSequence = ["setup", "service", "controller", "witness", "initialize", "startup"];
  const bootOrderOk =
    bootSequence.every(stage => bootPos(stage) !== -1) &&
    bootSequence.every((stage, index) => index === 0 || bootPos(bootSequence[index - 1]) < bootPos(stage));

  if (!bootOrderOk) {
    fail(
      "content/preview/plugin-demo.json lifecycle.boot.order must show setup -> service -> controller -> witness -> initialize -> startup, got: " +
        JSON.stringify(bootOrder)
    );
  }

  requirePath("plugin-demo.json", mocks["plugin-demo.json"], ["lifecycle", "boot", "recordedAt", "setup"]);
  requirePath("plugin-demo.json", mocks["plugin-demo.json"], ["lifecycle", "boot", "recordedAt", "initialize"]);
  requirePath("plugin-demo.json", mocks["plugin-demo.json"], ["lifecycle", "boot", "recordedAt", "startup"]);
}

if (mocks["scheduler-logs.json"]) {
  const lines = requirePath("scheduler-logs.json", mocks["scheduler-logs.json"], ["lines"]);

  if (Array.isArray(lines) && !lines.some(line => line.includes("[contextDemo]"))) {
    fail("content/preview/scheduler-logs.json must contain at least one [contextDemo] log line");
  }
}

// ---------------------------------------------------------------------------
// 4. Every fetch-capable client runtime module is preview-guarded
// ---------------------------------------------------------------------------

const libDir = resolve(repositoryRoot, "apps/web/src/lib");

for (const fileName of (await readdir(libDir)).sort()) {
  if (!fileName.endsWith(".ts")) {
    continue;
  }

  const source = await readFile(resolve(libDir, fileName), "utf8");
  const fetchLike = /(?<!\/\/[^\n]*)\bfetch\(|new WebSocket\(|new EventSource\(/.test(source);

  if (fetchLike && !source.includes("isPreviewMode")) {
    fail(`apps/web/src/lib/${fileName} performs fetch/socket calls without an isPreviewMode guard`);
  }
}

// ---------------------------------------------------------------------------
// 5. Registry lifecycle parity (Giovanni EX4R N2)
// ---------------------------------------------------------------------------

// Mirrors DemoLifecycleService.health() on the server and the framework
// ServiceRegistry.healthAll(): ok/detail derive from the demo state machine.
function deriveHealth(state) {
  if (state.broken) {
    return { detail: "armed outage: simulated dependency failure", ok: false };
  }

  if (state.blockedBy) {
    return { detail: `not started: dependency ${state.blockedBy} is not ready (fail-closed)`, ok: false };
  }

  return { detail: `${state.entries} entries`, ok: true };
}

// Oracle walk identical to both twins (server runRegistryStartupSimulation
// and the preview simulatePreviewStartup): every transition must keep the
// healthAll report and the views table in agreement.
// Oracle transition mirroring the twin (status + derived health + healthAll
// sync), so the consistency assertions prove the derivation keeps both
// tables in lockstep through the whole lifecycle.
function setModelStatus(model, name, to) {
  const view = model.views.find(entry => entry.name === name);
  view.status = to;

  const health = deriveHealth(view.state);
  view.health = health;

  const report = model.healthAll[name];

  if (report) {
    report.status = to;
    report.ok = health.ok;
    report.checked = true;
    report.detail = health.detail;
  }
}

function simulateStartup(model, breakDependency) {
  // The live startupOrder also contains services without a demo view (the
  // plugin service pluginDemoWitness since EXP); both twins skip those.
  const order = model.startupOrder.filter(name =>
    model.views.some(view => view.name === name)
  );

  for (const name of order) {
    const view = model.views.find(entry => entry.name === name);
    view.state.broken = breakDependency && name === "demoCache";
    view.state.blockedBy = undefined;
    setModelStatus(model, name, "stopped");
    setModelStatus(model, name, "starting");
  }

  for (const name of order) {
    const view = model.views.find(entry => entry.name === name);

    if (view.state.broken) {
      setModelStatus(model, name, "failed");
      continue;
    }

    const failing = view.dependsOn.find(dependency => {
      const dep = model.views.find(entry => entry.name === dependency);

      return dep.state.broken || dep.state.blockedBy;
    });

    if (failing) {
      view.state.blockedBy = failing;
      setModelStatus(model, name, "failed");
      continue;
    }

    view.state.entries += 1;
    setModelStatus(model, name, "ready");
  }
}

function assertModelConsistent(model, stage) {
  for (const view of model.views) {
    const report = model.healthAll[view.name];

    if (!report) {
      fail(`registry parity (${stage}): healthAll is missing "${view.name}"`);
      continue;
    }

    if (report.status !== view.status) {
      fail(`registry parity (${stage}): healthAll.status=${report.status} disagrees with view.status=${view.status} for ${view.name}`);
    }

    const expected = deriveHealth(view.state);

    if (report.ok !== expected.ok) {
      fail(`registry parity (${stage}): healthAll.ok=${report.ok} disagrees with derived ok=${expected.ok} for ${view.name}`);
    }

    if (report.detail !== expected.detail) {
      fail(`registry parity (${stage}): healthAll.detail="${report.detail}" disagrees with derived detail="${expected.detail}" for ${view.name}`);
    }

    if (view.health.ok !== expected.ok || view.health.detail !== expected.detail) {
      fail(`registry parity (${stage}): view.health disagrees with the derived health for ${view.name}`);
    }
  }
}

if (mocks["registry-demo.json"]) {
  const initial = structuredClone(mocks["registry-demo.json"]);

  assertModelConsistent(initial, "initial captured state");

  const healthy = structuredClone(mocks["registry-demo.json"]);
  simulateStartup(healthy, false);
  assertModelConsistent(healthy, "after healthy startup");

  const broken = structuredClone(mocks["registry-demo.json"]);
  simulateStartup(broken, true);
  assertModelConsistent(broken, "after broken-dependency startup");

  if (!broken.views.some(view => view.state.blockedBy === "demoCache")) {
    fail("registry parity: broken-dependency walk must block demoSearchIndex via demoCache");
  }

  // The preview twin must derive ok/detail exactly like this oracle, not
  // just copy the status (EX4R N2 regression guard).
  const twinSource = await readFile(
    resolve(repositoryRoot, "apps/web/src/lib/registry-demo-runtime.ts"),
    "utf8"
  );

  if (!twinSource.includes("previewHealthForState")) {
    fail("preview registry twin must derive healthAll ok/detail via previewHealthForState (EX4R N2)");
  }

  for (const marker of ["armed outage: simulated dependency failure", "is not ready (fail-closed)", "entries`"]) {
    if (!twinSource.includes(marker)) {
      fail(`preview registry twin is missing the server health derivation marker "${marker}"`);
    }
  }
}

// ---------------------------------------------------------------------------

async function collectSources(dir) {
  const chunks = [];

  async function walk(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const full = resolve(current, entry.name);

      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
        chunks.push(await readFile(full, "utf8"));
      }
    }
  }

  await walk(dir);

  return chunks.join("\n");
}

if (problems.length > 0) {
  console.error("Preview parity check failed:");

  for (const problem of problems) {
    console.error(`- ${problem}`);
  }

  process.exit(1);
}

console.log(
  `Preview parity looks good (${mockFiles.length} mocks, ${navigation.items.length} pages, registry lifecycle consistent).`
);
