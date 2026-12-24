#!/usr/bin/env node
// Security lab smoke test (EXPSTO-EX3).
//
// Section A (no server needed, unit-style): proves the EX2 review fixes on
// the live demo socket bridge: N1 rejectedHandshakes counts only
// stage=handshake errors (a stage=runtime error must NOT count), and N2 the
// bridge detaches its EventBus listeners on the SHUTDOWN lifecycle hook.
//
// Section B (against a started server): proves the security hook pipeline
// trace end to end: permitted resource (200 + allowed decision), forbidden
// resource (403 + denied decision from the beforeAuthorize hook), session
// with an invalid token (auth failure visible in the trace), the WebSocket
// rate-limit flood (ratelimited event + disconnect action), and the reported
// handshake token source.
//
// Usage: node scripts/smoke-security.mjs [--base-url http://127.0.0.1:3100]
//        [--log-path logs/application.log] [--username demo] [--password «redacted-secret»
//        [--skip-live]

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { EventBus, LifecycleHook, createEventPayload, hookManager } from "expresto-server";
import { io } from "socket.io-client";

import {
  attachLiveDemoSocketBridge,
  getLiveDemoSocketBridgeState,
  resolveHandshakeTokenSource
} from "../apps/server/dist/lib/live-demo-socket-bridge.js";

const RATE_LIMITED_EVENT = "expresto-examples.live.rate-limited";

function parseArgs(argv) {
  const args = {
    baseUrl: "http://127.0.0.1:3100",
    logPath: "logs/application.log",
    password: "showcase-2026!",
    skipLive: false,
    username: "demo"
  };

  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];

    if (flag === "--skip-live") {
      args.skipLive = true;
      continue;
    }

    const value = argv[index + 1];

    if (!value) {
      continue;
    }

    if (flag === "--base-url") {
      args.baseUrl = value;
    } else if (flag === "--log-path") {
      args.logPath = value;
    } else if (flag === "--username") {
      args.username = value;
    } else if (flag === "--password") {
      args.password = value;
    }
  }

  return args;
}

const args = parseArgs(process.argv.slice(2));
const startedAt = Date.now();

function step(message) {
  console.log(`[smoke-security] ${message}`);
}

function fail(message) {
  console.error(`[smoke-security] FAIL: ${message}`);
  process.exit(1);
}

function sleep(ms) {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

function withTimeout(promise, ms, label) {
  let timer;

  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms: ${label}`)), ms);
    })
  ]);
}

// ---------------------------------------------------------------------------
// Section A: bridge unit checks (N1 stage-scoped handshake counting,
// N2 shutdown listener cleanup, token source precedence).
// ---------------------------------------------------------------------------
async function runBridgeUnitChecks() {
  step("Section A: bridge unit checks (no server).");

  // Token source precedence (documented order).
  const sourceChecks = [
    [{ auth: { token: "t" }, query: { token: "q" } }, "auth.token"],
    [{ query: { token: "q" } }, "query.token"],
    [{ headers: { authorization: "Bearer abc" } }, "authorization-header"],
    [{}, "unknown"]
  ];

  for (const [handshake, expected] of sourceChecks) {
    const actual = resolveHandshakeTokenSource(handshake);

    if (actual !== expected) {
      fail(`N-token: expected token source "${expected}", got "${actual}" for ${JSON.stringify(handshake)}`);
    }
  }

  step("Token source precedence OK (auth.token > query.token > header > unknown).");

  const eventBus = new EventBus();
  const ioEmits = [];
  const ioHandlers = { connection: [] };
  const fakeIo = {
    emit: (event, payload) => {
      ioEmits.push({ event, payload });
    },
    off: (event, handler) => {
      ioHandlers[event] = (ioHandlers[event] ?? []).filter(entry => entry !== handler);
    },
    on: (event, handler) => {
      (ioHandlers[event] ??= []).push(handler);
    }
  };
  const fakeLogger = { app: { error: () => {}, info: () => {}, warn: () => {} } };
  const fakeRuntime = {
    config: { websocket: { path: "/socket.io" } },
    getSocketServer: () => fakeIo,
    logger: fakeLogger
  };

  attachLiveDemoSocketBridge(fakeRuntime, eventBus);

  if (!getLiveDemoSocketBridgeState().attached) {
    fail("N-attach: bridge did not attach to the fake runtime.");
  }

  // Connection handler reports the token source of the handshake.
  ioHandlers.connection.forEach(handler =>
    handler({ handshake: { auth: { token: "jwt" } }, id: "unit-socket", on: () => {} })
  );

  if (getLiveDemoSocketBridgeState().lastTokenSource !== "auth.token") {
    fail(`N-token-report: expected lastTokenSource "auth.token", got "${getLiveDemoSocketBridgeState().lastTokenSource}".`);
  }

  const before = getLiveDemoSocketBridgeState().rejectedHandshakes;

  // N1 case 1: stage=runtime error must NOT count as a rejected handshake.
  eventBus.emit(
    "expresto-server.websocket.error",
    createEventPayload("smoke-unit", { reason: "rate_limit_error", stage: "runtime" })
  );

  if (getLiveDemoSocketBridgeState().rejectedHandshakes !== before) {
    fail("N1: a stage=runtime websocket.error incremented rejectedHandshakes.");
  }

  step("N1 case 1 OK: stage=runtime error did not increment rejectedHandshakes.");

  // N1 case 2: stage=handshake error must count.
  eventBus.emit(
    "expresto-server.websocket.error",
    createEventPayload("smoke-unit", { reason: "missing_token", stage: "handshake" })
  );

  if (getLiveDemoSocketBridgeState().rejectedHandshakes !== before + 1) {
    fail("N1: a stage=handshake websocket.error did not increment rejectedHandshakes.");
  }

  step("N1 case 2 OK: stage=handshake error incremented rejectedHandshakes.");

  // N2: SHUTDOWN must detach all bridge EventBus listeners. Observable
  // proof: before shutdown the relay listeners forward events to the (fake)
  // shared server and count ratelimited events; after shutdown nothing of
  // that happens anymore.
  eventBus.emit(
    "expresto-examples.demo.scheduler.clock-tick",
    createEventPayload("smoke-unit", { isoTime: new Date().toISOString(), timeLabel: "unit" })
  );

  if (!ioEmits.some(entry => entry.event === "expresto-examples.live.clock-tick")) {
    fail("N2 precondition: clock tick was not relayed to the socket server before shutdown.");
  }

  eventBus.emit(
    "expresto-server.websocket.ratelimited",
    createEventPayload("smoke-unit", { action: "disconnect", count: 21, limit: 20, scope: "message", windowMs: 15000 })
  );

  if (getLiveDemoSocketBridgeState().rateLimitedEvents < 1) {
    fail("N2 precondition: ratelimited event was not observed before shutdown.");
  }

  await hookManager.emit(LifecycleHook.SHUTDOWN, {
    config: fakeRuntime.config,
    eventBus,
    logger: fakeLogger,
    services: { set: () => {}, get: () => undefined }
  });

  ioEmits.length = 0;
  const rateLimitedAfter = getLiveDemoSocketBridgeState().rateLimitedEvents;

  eventBus.emit(
    "expresto-examples.demo.scheduler.clock-tick",
    createEventPayload("smoke-unit", { isoTime: new Date().toISOString(), timeLabel: "unit" })
  );

  eventBus.emit(
    "expresto-server.websocket.ratelimited",
    createEventPayload("smoke-unit", { action: "disconnect", count: 22, limit: 20, scope: "message", windowMs: 15000 })
  );

  if (ioEmits.length > 0) {
    fail(`N2: bridge still relays events after SHUTDOWN (${JSON.stringify(ioEmits.map(entry => entry.event))}).`);
  }

  if (getLiveDemoSocketBridgeState().rateLimitedEvents !== rateLimitedAfter) {
    fail("N2: rateLimitedEvents still incremented after SHUTDOWN cleanup.");
  }

  // After cleanup a late handshake error must not count anymore.
  const afterShutdown = getLiveDemoSocketBridgeState().rejectedHandshakes;

  eventBus.emit(
    "expresto-server.websocket.error",
    createEventPayload("smoke-unit", { reason: "missing_token", stage: "handshake" })
  );

  if (getLiveDemoSocketBridgeState().rejectedHandshakes !== afterShutdown) {
    fail("N2: rejectedHandshakes still incremented after SHUTDOWN cleanup.");
  }

  if (getLiveDemoSocketBridgeState().attached) {
    fail("N2: bridge still reports attached after SHUTDOWN cleanup.");
  }

  step("N2 OK: SHUTDOWN detached all bridge listeners and cleared the attach guard.");
}

// ---------------------------------------------------------------------------
// Section B: live server checks.
// ---------------------------------------------------------------------------
async function login() {
  const credentials = Buffer.from(`${args.username}:${args.password}`).toString("base64");
  const response = await fetch(`${args.baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}` }
  });

  if (!response.ok) {
    fail(`Login failed with HTTP ${response.status}. Is the example server running at ${args.baseUrl}?`);
  }

  const body = await response.json();

  if (typeof body.token !== "string" || body.token.length === 0) {
    fail("Login response did not contain a JWT token.");
  }

  step(`Login OK, JWT received for user ${body.user?.username ?? args.username}.`);

  return body.token;
}

async function getJson(path, token) {
  const response = await fetch(`${args.baseUrl}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });

  let body = null;

  try {
    body = await response.json();
  } catch {
    body = null;
  }

  return { body, status: response.status };
}

function readLogCandidates() {
  const candidates = [args.logPath, "apps/server/logs/application.log", "logs/application.log"];

  return [...new Set(candidates.map(candidate => resolve(candidate)))];
}

function findRecentLogLine(needle, sinceIso) {
  for (const logPath of readLogCandidates()) {
    let text;

    try {
      text = readFileSync(logPath, "utf8");
    } catch {
      continue;
    }

    for (const line of text.split("\n")) {
      if (!line.includes(needle)) {
        continue;
      }

      let parsed;

      try {
        parsed = JSON.parse(line);
      } catch {
        continue;
      }

      if (typeof parsed.startTime === "string" && parsed.startTime < sinceIso) {
        continue;
      }

      return { line, logPath };
    }
  }

  return null;
}

async function waitFor(predicate, ms, label) {
  const deadline = Date.now() + ms;

  while (Date.now() < deadline) {
    if (await predicate()) {
      return;
    }

    await sleep(250);
  }

  fail(`Timed out waiting for: ${label}`);
}

async function runLiveChecks() {
  step("Section B: live security lab checks.");

  const token = await login();

  // 1. Permitted resource: full pipeline passes, controller answers 200.
  const permitted = await getJson("/api/demo/security/permitted", token);

  if (permitted.status !== 200 || permitted.body?.ok !== true) {
    fail(`Permitted resource expected 200/ok, got ${permitted.status} ${JSON.stringify(permitted.body)}.`);
  }

  step("Permitted resource OK: HTTP 200 from the controller.");

  // 2. Forbidden resource: beforeAuthorize hook denies with 403.
  const forbidden = await getJson("/api/demo/security/forbidden", token);

  if (forbidden.status !== 403) {
    fail(`Forbidden resource expected HTTP 403 from the hook, got ${forbidden.status}.`);
  }

  step("Forbidden resource OK: HTTP 403 (hook denied before the controller).");

  // 3. Session with an invalid token: authentication fails (403 per docs).
  const invalidSession = await getJson("/api/auth/session", "not-a-valid-token");

  if (invalidSession.status !== 403) {
    fail(`Invalid-token session expected HTTP 403, got ${invalidSession.status}.`);
  }

  step("Invalid-token session OK: HTTP 403 (framework JWT rejection).");

  // 4. Snapshot: the hook pipeline trace shows all three cases.
  const snapshot = await waitForSnapshotTrace(token);

  const permittedTrace = snapshot.recentTraces.find(
    trace => trace.path.endsWith("/demo/security/permitted") && trace.result === "allowed"
  );
  const forbiddenTrace = snapshot.recentTraces.find(
    trace => trace.path.endsWith("/demo/security/forbidden") && trace.result === "denied"
  );
  const invalidSessionTrace = snapshot.recentTraces.find(
    trace => trace.path.endsWith("/auth/session") && trace.result === "denied"
  );

  if (!permittedTrace) {
    fail("Trace proof missing: no allowed trace for /api/demo/security/permitted.");
  }

  const permittedStages = permittedTrace.stages.map(entry => entry.stage).join(",");

  for (const stage of ["beforeAuth", "authenticate", "afterAuth", "beforeAuthorize", "afterAuthorize"]) {
    if (!permittedStages.includes(stage)) {
      fail(`Permitted trace is missing stage "${stage}". Recorded: ${permittedStages}`);
    }
  }

  step(`Pipeline trace OK (allowed): ${permittedStages} -> allowed ${permittedTrace.status}.`);

  if (!forbiddenTrace) {
    fail("Trace proof missing: no denied trace for /api/demo/security/forbidden.");
  }

  // The blocking rule is that the pipeline stops AT beforeAuthorize: no
  // afterAuthorize stage may exist. pluginWitness is a trailing observer
  // stage recorded by the demo plugin's decision-event subscription (it
  // fires after the decision closes the pipeline), so it is excluded from
  // the "denied at which stage" assertion.
  const forbiddenPipelineStages = forbiddenTrace.stages
    .map(entry => entry.stage)
    .filter(stage => stage !== "pluginWitness");
  const forbiddenLastStage = forbiddenPipelineStages[forbiddenPipelineStages.length - 1];

  if (forbiddenTrace.status !== 403 || forbiddenLastStage !== "beforeAuthorize") {
    fail(
      `Forbidden trace expected status 403 ending at beforeAuthorize, got status=${forbiddenTrace.status} lastStage=${forbiddenLastStage}.`
    );
  }

  if (!forbiddenTrace.stages.some(entry => entry.stage === "pluginWitness")) {
    fail(
      `Forbidden trace is missing the pluginWitness observer stage recorded by the demo plugin subscription. Stages: ${forbiddenTrace.stages.map(entry => entry.stage).join(",")}`
    );
  }

  step(`Deny trace OK: denied at beforeAuthorize, decision status ${forbiddenTrace.status}, error "${forbiddenTrace.error}".`);

  if (!invalidSessionTrace) {
    fail("Trace proof missing: no denied trace for /api/auth/session (invalid token).");
  }

  if (!invalidSessionTrace.stages.some(entry => entry.stage === "authenticate")) {
    fail("Invalid-token trace is missing the failed authenticate stage.");
  }

  step("Auth-failure trace OK: beforeAuth + failed authenticate visible, decision denied.");

  // The UI login that started this smoke run must be traced as well.
  const loginTrace = snapshot.recentTraces.find(
    trace => trace.path.endsWith("/auth/login") && trace.result === "allowed"
  );

  if (!loginTrace) {
    fail("Trace proof missing: no allowed trace for the Basic-auth login from this UI/CLI.");
  }

  step(`Login trace OK: ${loginTrace.stages.map(entry => entry.stage).join(",")} -> allowed ${loginTrace.status}.`);

  // 5. Rate limiting: flood the socket past maxMessagesPerSocket.
  const liveSnapshot = await getJson("/api/demo/live-demo", null);
  const rateLimit = liveSnapshot.body?.websocket?.rateLimit;

  if (!rateLimit?.enabled || typeof rateLimit.maxMessagesPerSocket !== "number") {
    fail(`Expected an enabled websocket.rateLimit with maxMessagesPerSocket, got ${JSON.stringify(rateLimit)}.`);
  }

  step(`Rate limit config live: ${rateLimit.maxMessagesPerSocket} messages / ${rateLimit.windowMs}ms, action=${rateLimit.action}.`);

  const socket = io(args.baseUrl, {
    auth: { token },
    path: "/socket.io",
    reconnection: false,
    transports: ["websocket"]
  });

  // Best effort: the bridge relays the ratelimited event over the shared
  // socket, but the framework closes the socket in the same tick
  // (disconnect(true)), so the frame can lose the race against the close.
  // The authoritative proofs below are the snapshot and the structured log,
  // and the UI feed is fed from the same snapshot polling fallback.
  let relayedOverSocket = false;

  socket.on(RATE_LIMITED_EVENT, () => {
    relayedOverSocket = true;
  });

  await withTimeout(
    new Promise((resolvePromise, reject) => {
      socket.once("connect", resolvePromise);
      socket.once("connect_error", reject);
    }),
    5000,
    "flood socket connect"
  );

  const floodSize = rateLimit.maxMessagesPerSocket + 5;

  for (let index = 1; index <= floodSize; index += 1) {
    socket.emit("expresto-examples.demo.flood", { seq: index });
  }

  step(`Flood sent: ${floodSize} messages (limit ${rateLimit.maxMessagesPerSocket}).`);

  // The configured disconnect action must close the socket.
  await withTimeout(
    new Promise(resolvePromise => {
      if (!socket.connected) {
        resolvePromise();
        return;
      }

      socket.once("disconnect", () => resolvePromise());
    }),
    5000,
    "socket disconnect after rate limit"
  );

  step("Disconnect OK: the server closed the flooded socket (action=disconnect).");

  if (relayedOverSocket) {
    step("Bonus: the ratelimited relay event also arrived over the socket before the close.");
  }

  // 6. Snapshot and server log both prove the ratelimited event.
  await waitFor(async () => {
    const probe = await getJson("/api/demo/live-demo", null);
    const ws = probe.body?.websocket;

    return (
      ws.rateLimitedEvents >= 1 &&
      ws.recentRateLimits.some(entry => entry.scope === "message") &&
      probe.body?.transport?.messages.some(entry => entry.kind === "rate-limited")
    );
  }, 10000, "ratelimited entries in the live-demo snapshot");

  step("Snapshot proof OK: rateLimitedEvents, recentRateLimits, and the transport feed all show the event.");

  const logHit = findRecentLogLine("Live demo socket rate limited", new Date(startedAt).toISOString());

  if (!logHit) {
    fail("Log proof missing: no structured \"Live demo socket rate limited\" line since smoke start.");
  }

  step(`Log proof OK: ${logHit.logPath}`);

  // 7. Token source: the smoke connected via auth.token; the bridge saw it.
  const tokenSourceProbe = await getJson("/api/demo/live-demo", null);
  const tokenSource = tokenSourceProbe.body?.websocket?.lastTokenSource;

  if (tokenSource !== "auth.token") {
    fail(`Expected lastTokenSource "auth.token" from the smoke connection, got "${tokenSource}".`);
  }

  step("Token source proof OK: bridge reported auth.token for the live handshake.");

  socket.close();
}

async function waitForSnapshotTrace(token) {
  let snapshot = null;

  await waitFor(async () => {
    const probe = await getJson("/api/demo/security", token);

    snapshot = probe.body;

    return (
      snapshot?.recentTraces?.some(trace => trace.path.endsWith("/auth/login") && trace.result === "allowed") &&
      snapshot?.recentTraces?.some(trace => trace.path.endsWith("/demo/security/permitted")) &&
      snapshot?.recentTraces?.some(trace => trace.path.endsWith("/demo/security/forbidden")) &&
      snapshot?.recentTraces?.some(trace => trace.path.endsWith("/auth/session") && trace.result === "denied")
    );
  }, 10000, "security snapshot to contain all demo traces");

  return snapshot;
}

async function main() {
  await runBridgeUnitChecks();

  if (args.skipLive) {
    step("Skipping live section (--skip-live).");
    return;
  }

  await runLiveChecks();
}

main()
  .then(() => {
    step(`SMOKE OK: security lab verified end to end in ${Date.now() - startedAt}ms.`);
  })
  .catch(error => fail(error instanceof Error ? error.stack : String(error)));
