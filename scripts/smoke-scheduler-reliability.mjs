#!/usr/bin/env node
// EXPSTO-EX4 smoke: scheduler reliability + registry lifecycle, end to end.
//
// Proves against a running server (npm start, :3100):
//   1. flakyDemo armed "fail"   -> job.retry delayMs=1000 then 2000, job.error
//                                  exhausted=true attempts=3 (cause=error)
//   2. flakyDemo armed "timeout" -> job.timeout entries, exhausted error with
//                                  cause=timeout
//   3. slowDemo armed            -> job.skipped reason=running (reentrancy)
//   4. registry broken startup   -> fail-closed blocked dependent +
//                                  services.status.changed event log
//   5. contextDemo               -> [contextDemo] lines in the JWT /__logs
//                                  tail and received emissions in the snapshot
//
// Prints an event-log excerpt for the FERTIG comment and disarms everything
// on the way out. Usage:
//   node scripts/smoke-scheduler-reliability.mjs [user] [password] [baseUrl]

const BASE = process.argv[4] ?? "http://127.0.0.1:3100";
const USER = process.argv[2] ?? "demo";
const PASSWORD = process.argv[3] ?? "showcase-2026!";

let failures = 0;
const collected = [];

function check(condition, label) {
  if (condition) {
    console.log(`PASS ${label}`);
  } else {
    failures += 1;
    console.log(`FAIL ${label}`);
  }
}

function sleep(ms) {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

let token = "";

async function api(path, { method = "GET", body } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "content-type": "application/json" } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });

  const text = await response.text();
  let data = null;

  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  return { status: response.status, data };
}

async function login() {
  const basic = Buffer.from(`${USER}:${PASSWORD}`).toString("base64");
  const response = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}` }
  });

  if (!response.ok) {
    throw new Error(`login failed with ${response.status}`);
  }

  token = (await response.json()).token;
}

async function snapshot() {
  const { data } = await api("/api/demo/live-demo");

  return data.schedulerDemo;
}

// Polls the shared live snapshot until predicate(feed) holds or the deadline
// passes; returns the matching entries (newest first).
async function waitFor(label, predicate, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const demo = await snapshot();
    const matches = demo.feed.filter(predicate);

    if (matches.length > 0) {
      return matches;
    }

    await sleep(1000);
  }

  console.log(`TIMEOUT waiting for: ${label}`);

  return [];
}

async function arm(mode) {
  const result = await api("/api/demo/scheduler/arm", { method: "POST", body: { mode } });

  if (result.status !== 200) {
    throw new Error(`arm ${mode} failed: ${JSON.stringify(result.data)}`);
  }
}

async function armSlow(enabled) {
  const result = await api("/api/demo/scheduler/slow", { method: "POST", body: { enabled } });

  if (result.status !== 200) {
    throw new Error(`arm slow=${enabled} failed: ${JSON.stringify(result.data)}`);
  }
}

function report(label, entries) {
  console.log(`\n--- ${label} ---`);

  for (const entry of entries.slice(0, 6)) {
    console.log(`${entry.ts} ${entry.event} :: ${entry.summary}${entry.detail ? ` :: ${entry.detail}` : ""}`);
    collected.push(entry);
  }

  check(entries.length > 0, `${label}: at least one entry recorded`);
}

// ---------------------------------------------------------------------------

await login();
console.log(`logged in against ${BASE}`);

// Fail-closed precondition: ops endpoints require the JWT.
const noAuthHeader = token;
token = "";
const servicesNoAuth = await api("/api/__services");
const logsNoAuth = await api("/api/__logs/application?lines=5");
token = noAuthHeader;
check(servicesNoAuth.status === 401, "GET /__services without token answers 401 (fail-closed)");
check(logsNoAuth.status === 401, "GET /__logs without token answers 401 (fail-closed)");

// 1. armed failure -> retry with growing delayMs -> exhausted error.
// Wait for the run to COMPLETE (exhausted error), then evaluate the whole
// feed: polling earlier would race the second backoff step.
await arm("fail");

const failError = await waitFor(
  "flakyDemo exhausted error (fail mode)",
  entry => entry.event === "scheduler.job.error" && entry.job === "flakyDemo" && entry.exhausted === true && entry.cause !== "timeout",
  90000
);
report("flakyDemo armed fail: exhausted job.error", failError);

const retries = (await snapshot()).feed.filter(
  entry => entry.event === "scheduler.job.retry" && entry.job === "flakyDemo"
);
report("flakyDemo armed fail: job.retry entries", retries);

const delays = retries.map(entry => entry.delayMs).filter(value => typeof value === "number").sort((a, b) => a - b);

check(
  delays.length >= 2 && delays[0] === 1000 && delays[1] === 2000,
  `retry delayMs grows exponentially (observed: ${delays.join(", ") || "none"})`
);

check(
  failError.some(entry => entry.attempts === 3 && entry.maxAttempts === 3),
  "exhausted error reports attempts=3 of maxAttempts=3"
);

// 2. armed timeout -> job.timeout per attempt -> exhausted error cause=timeout.
await arm("timeout");

const timeoutError = await waitFor(
  "flakyDemo exhausted error (timeout mode)",
  entry => entry.event === "scheduler.job.error" && entry.job === "flakyDemo" && entry.cause === "timeout",
  90000
);
report("flakyDemo armed timeout: exhausted job.error", timeoutError);

const timeouts = (await snapshot()).feed.filter(
  entry => entry.event === "scheduler.job.timeout" && entry.job === "flakyDemo"
);
report("flakyDemo armed timeout: job.timeout entries", timeouts);

check(
  timeouts.some(entry => entry.timeoutMs === 2000),
  "timeout entries carry the configured timeoutMs=2000"
);

// 3. armed slow run -> colliding cron triggers -> job.skipped.
await armSlow(true);
const skipped = await waitFor(
  "slowDemo skipped entries",
  entry => entry.event === "scheduler.job.skipped" && entry.job === "slowDemo" && entry.reason === "running",
  45000
);
report("slowDemo armed slow: job.skipped entries", skipped);

// 4. registry lifecycle: fail-closed startup + status event log.
const brokenRun = await api("/api/demo/registry/startup", { method: "POST", body: { break: true } });

check(brokenRun.status === 200, "POST /api/demo/registry/startup {break:true} answers 200");
check(
  Array.isArray(brokenRun.data.blockedServices) && brokenRun.data.blockedServices.includes("demoSearchIndex"),
  `fail-closed run blocks demoSearchIndex (blockedServices: ${JSON.stringify(brokenRun.data.blockedServices)})`
);

const registry = await api("/api/demo/registry");
const cacheView = registry.data.views.find(view => view.name === "demoCache");
const indexView = registry.data.views.find(view => view.name === "demoSearchIndex");

check(cacheView?.status === "failed", "demoCache reaches status failed (armed outage)");
check(indexView?.status === "failed" && indexView?.state?.blockedBy === "demoCache", "demoSearchIndex is blocked fail-closed (blockedBy demoCache)");
check(
  registry.data.healthAll?.demoSearchIndex?.ok === false && String(registry.data.healthAll?.demoSearchIndex?.detail).includes("fail-closed"),
  "healthAll() reports the blocked service as unhealthy with the fail-closed detail"
);

const statusEvents = registry.data.statusEvents ?? [];

check(statusEvents.length > 0, `services.status.changed events recorded (${statusEvents.length} in the status log)`);
report("registry: services.status.changed entries", statusEvents.slice(0, 4));

// 5. contextDemo facets: ctx.logger via /__logs tail, ctx.eventBus via the
// received emission in the snapshot.
const logs = await api("/api/__logs/application?lines=120");

check(logs.status === 200, "GET /__logs/application with JWT answers 200");
check(
  typeof logs.data === "string" && logs.data.includes("[contextDemo]"),
  "the structured application log tail contains [contextDemo] ctx.logger lines"
);

const demo = await snapshot();

check(demo.contextDemo.emissions > 0, `contextDemo ctx.eventBus emissions received (${demo.contextDemo.emissions})`);
check(
  demo.contextDemo.lastEmission?.facets?.schedulerMode === "attached",
  "ctx.config facets captured inside the job (schedulerMode=attached)"
);

// Cleanup: leave the runtime in the steady state.
await arm("succeed");
await armSlow(false);
await api("/api/demo/registry/startup", { method: "POST", body: { break: false } });
console.log("\nsteady state restored (flaky disarmed, slow disarmed, registry healthy)");

console.log(`\n=== collected event-log excerpt (${collected.length} entries) ===`);

for (const entry of collected) {
  console.log(`${entry.ts} ${entry.event} :: ${entry.summary}`);
}

if (failures > 0) {
  console.error(`\nSMOKE FAILED: ${failures} check(s) failed`);
  process.exit(1);
}

console.log("\nSMOKE PASSED");
