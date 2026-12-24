#!/usr/bin/env node
// Unified AP9 smoke suite (EXPSTO-EX7 acceptance criterion 1).
//
// Runs every feature of the example app against a live server and prints a
// per-check PASS/FAIL checklist. Exits non-zero when any check fails.
//
// Checks (grouped, each parsed individually):
//   A  bootstrap/system info, public route reachability
//   B  login Basic -> JWT, wrong credentials 401
//   C  protected route with and without token
//   D  EventBus preset -> board entry (content + time proof, capped-ring safe)
//   E  scheduler feed freshness (newest tick age < 11s; a freshly booted
//      server is given a bounded window for the first cron tick)
//   F  WebSocket: connect, tick, EventBus relay, bad-token rejection,
//      missing-token rejection, rate-limit disconnect (flood)
//   G  ops: /__health 200 -> arm fail -> 503 -> restore -> 200,
//      /__services, /__loglevel GET/PUT roundtrip + 400 on invalid level
//   H  request-id echo (custom, sanitized, generated)
//   I  plugin rollback scenario twice in a row (per-run proofs both times)
//
// Usage:
//   node scripts/smoke.mjs [--base-url http://127.0.0.1:3100]
//                          [--username demo] [--password «redac...et»]
//                          [--skip-ws]
//
// The server itself must already run (npm start). The script never starts
// or stops servers; it only observes them.

import process from "node:process";

import { io } from "socket.io-client";

const CLOCK_TICK_EVENT = "expresto-examples.live.clock-tick";
const EVENT_BUS_EVENT = "expresto-examples.live.eventbus-message";
const RATE_LIMITED_EVENT = "expresto-examples.live.rate-limited";
const FLOOD_EVENT = "expresto-examples.demo.flood";
// Check D compares a client-side timestamp with a server-side recordedAt.
// On one machine they share a clock; across hosts a small skew is tolerated
// so the proof stays honest against --base-url targets on other machines.
const CLOCK_SKEW_TOLERANCE_MS = 2000;

function parseArgs(argv) {
  const args = {
    baseUrl: "http://127.0.0.1:3100",
    password: "showcase-2026!",
    skipWs: false,
    username: "demo"
  };

  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = argv[index + 1];

    if (flag === "--skip-ws") {
      args.skipWs = true;
      continue;
    }

    if (!value) {
      continue;
    }

    if (flag === "--base-url") {
      args.baseUrl = value;
    } else if (flag === "--username") {
      args.username = value;
    } else if (flag === "--password") {
      args.password = value;
    }
  }

  return args;
}

const args = parseArgs(process.argv.slice(2));
const results = [];

function record(group, name, ok, detail) {
  results.push({ detail, group, name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} [${group}] ${name}${detail ? ` :: ${detail}` : ""}`);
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

async function api(path, { body, headers = {}, method = "GET", token } = {}) {
  const requestHeaders = { ...headers };

  if (token) {
    requestHeaders.Authorization = `Bearer ${token}`;
  }

  if (body !== undefined) {
    requestHeaders["content-type"] = "application/json";
  }

  const response = await fetch(`${args.baseUrl}${path}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: requestHeaders,
    method
  });
  const text = await response.text();
  let json = null;

  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }

  return { body: json, headers: response.headers, status: response.status, text };
}

async function login(password = args.password) {
  const basic = Buffer.from(`${args.username}:${password}`).toString("base64");

  return api("/api/auth/login", {
    headers: { Authorization: `Basic ${basic}` },
    method: "POST"
  });
}

function openSocket(token) {
  return io(args.baseUrl, {
    auth: token ? { token } : {},
    path: "/socket.io",
    reconnection: false,
    transports: ["websocket"]
  });
}

function connectOnce(socket, ms, label) {
  return withTimeout(
    new Promise((resolvePromise, reject) => {
      socket.once("connect", () => resolvePromise());
      socket.once("connect_error", error => reject(error));
    }),
    ms,
    label
  );
}

function waitForEvent(socket, event, ms, label) {
  return withTimeout(
    new Promise((resolvePromise, reject) => {
      socket.once(event, payload => resolvePromise(payload));
      socket.once("disconnect", reason => reject(new Error(`disconnected (${reason})`)));
    }),
    ms,
    label
  );
}

function closeQuietly(socket) {
  try {
    socket.disconnect();
  } catch {
    // The socket may already be gone after a server-side disconnect.
  }
}

async function main() {
  // A. Bootstrap / system info (public route).
  const health = await api("/api/system/health");
  record(
    "A",
    "GET /api/system/health -> 200 with bootstrap metadata (public route)",
    health.status === 200 && health.body?.status === "ready",
    `HTTP ${health.status} status=${health.body?.status} contextRoot=${health.body?.contextRoot}`
  );

  // A2. Handler-styles demo controller: one controller, the documented
  // authoring styles plus sync/async semantics, each route reporting the
  // style that served it.
  const stylesIndex = await api("/api/demo/handler-styles");
  record(
    "A",
    "GET /api/demo/handler-styles -> 200 with six style entries (public route)",
    stylesIndex.status === 200 && (stylesIndex.body?.styles ?? []).length === 6,
    `HTTP ${stylesIndex.status} styles=${(stylesIndex.body?.styles ?? []).length}`
  );

  const classStyle = await api("/api/demo/handler-styles/class");
  record(
    "A",
    "GET /api/demo/handler-styles/class -> 200 served by class method reference",
    classStyle.status === 200 && classStyle.body?.style === "Class method reference",
    `HTTP ${classStyle.status} style=${classStyle.body?.style} handler=${classStyle.body?.handler}`
  );

  const awaitStyle = await api("/api/demo/handler-styles/await");
  record(
    "A",
    "GET /api/demo/handler-styles/await -> 200 served by async handler that awaited healthAll",
    awaitStyle.status === 200 && awaitStyle.body?.awaited === true && awaitStyle.body?.health !== undefined,
    `HTTP ${awaitStyle.status} awaited=${awaitStyle.body?.awaited} healthServices=${Object.keys(awaitStyle.body?.health ?? {}).length}`
  );

  const rejectedStyle = await api("/api/demo/handler-styles/reject");
  record(
    "A",
    "GET /api/demo/handler-styles/reject -> 500 structured envelope (Express 5 forwards the async rejection)",
    rejectedStyle.status === 500 && typeof rejectedStyle.body?.error?.message === "string",
    `HTTP ${rejectedStyle.status} code=${rejectedStyle.body?.error?.code} requestId=${rejectedStyle.body?.requestId ? "present" : "missing"}`
  );

  // B. Login Basic -> JWT; wrong credentials rejected.
  const loginOk = await login();
  const token = typeof loginOk.body?.token === "string" ? loginOk.body.token : null;
  record(
    "B",
    "POST /api/auth/login with Basic credentials -> JWT",
    loginOk.status === 200 && token !== null,
    `HTTP ${loginOk.status} user=${loginOk.body?.user?.username}`
  );

  const loginBad = await login("definitely-not-the-password");
  record(
    "B",
    "POST /api/auth/login with wrong credentials -> 401",
    loginBad.status === 401,
    `HTTP ${loginBad.status}`
  );

  if (token === null) {
    finish();
    return;
  }

  // C. Protected route with and without token. The demo snapshot routes are
  // public by design (preview parity); /api/auth/session is the canonical
  // JWT-protected read.
  const withoutToken = await api("/api/auth/session");
  const withToken = await api("/api/auth/session", { token });
  record("C", "GET /api/auth/session without token -> 401", withoutToken.status === 401, `HTTP ${withoutToken.status}`);
  record("C", "GET /api/auth/session with token -> 200", withToken.status === 200, `HTTP ${withToken.status}`);

  // D. EventBus preset -> board entry. The board is a capped ring
  // (MAX_EVENT_ENTRIES=6 via prependLimited in core-feature-demo.ts), so
  // length growth is NOT a valid proof: on a saturated board a correct emit
  // evicts the oldest entry and the length stays pinned at the cap. Prove
  // the delivery by content and time instead: the newest entry must be the
  // greeting just emitted, and it must be fresh - either its recordedAt is
  // at/after the emit call (small clock-skew tolerance) or it differs from
  // the previous newest entry (the ring always prepends, so a fresh entry
  // wins slot 0 even when the length is capped). The entries carry no id
  // field, so the previous-entry comparison uses the content signature.
  const snapshotBefore = await api("/api/demo/core-features", { token });
  const newestBefore = (snapshotBefore.body?.eventSystem?.recentEvents ?? [])[0];
  const emitStartedAt = Date.now();
  const emitted = await api("/api/demo/events/greeting", { method: "POST", token });
  const snapshotAfter = await api("/api/demo/core-features", { token });
  const boardEntries = snapshotAfter.body?.eventSystem?.recentEvents ?? [];
  const newest = boardEntries[0];
  const newestRecordedAtMs = newest?.recordedAt ? Date.parse(newest.recordedAt) : Number.NaN;
  const freshByTime = Number.isFinite(newestRecordedAtMs) && newestRecordedAtMs >= emitStartedAt - CLOCK_SKEW_TOLERANCE_MS;
  const freshByEntry =
    newest !== undefined &&
    (newestBefore === undefined ||
      newest.recordedAt !== newestBefore.recordedAt ||
      newest.text !== newestBefore.text);
  record(
    "D",
    "POST /api/demo/events/greeting -> board entry (presetId greeting)",
    emitted.status === 200 && newest?.presetId === "greeting" && (freshByTime || freshByEntry),
    `HTTP ${emitted.status} board=${boardEntries.length} newest=${newest?.presetId} ` +
      `recordedAt=${newest?.recordedAt} freshByTime=${freshByTime} freshByEntry=${freshByEntry}`
  );

  // E. Scheduler feed freshness. The clockDemo cron fires every 10s, so a
  // server younger than the first cron pass legitimately has no ticks yet.
  // Wait a bounded window for the FIRST tick instead of failing inside that
  // freshness window. Once ticks exist the < 11s rule is judged immediately
  // and unchanged: a stale tick still fails right away, no extra waiting.
  let newestTick;
  let tickAgeMs = Number.NaN;

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const live = await api("/api/demo/live-demo", { token });
    const ticks = live.body?.scheduler?.recentTicks ?? [];
    newestTick = ticks[0];

    if (newestTick !== undefined) {
      tickAgeMs = Date.now() - Date.parse(newestTick.recordedAt);
      break;
    }

    await sleep(1000);
  }

  record(
    "E",
    "scheduler feed newest tick age < 11s",
    newestTick !== undefined && tickAgeMs >= 0 && tickAgeMs < 11000,
    newestTick
      ? `age=${Math.round(tickAgeMs)}ms recordedAt=${newestTick.recordedAt}`
      : "no ticks recorded within 12s"
  );

  // F. WebSocket suite.
  if (!args.skipWs) {
    await runWebSocketSuite(token);
  } else {
    console.log("SKIP [F] WebSocket suite (--skip-ws)");
  }

  // G. Ops endpoints.
  await runOpsSuite(token);

  // H. Request-id echo.
  const customId = `ap9-smoke-${Date.now()}`;
  const customProbe = await api("/api/demo/ops/trace", {
    headers: { "x-request-id": customId },
    token
  });
  record(
    "H",
    "custom x-request-id echoed verbatim",
    customProbe.headers.get("x-request-id") === customId,
    `echo=${customProbe.headers.get("x-request-id")}`
  );

  const unsafeProbe = await api("/api/demo/ops/trace", {
    headers: { "x-request-id": "ap9!!<> unsafe #id" },
    token
  });
  const unsafeEcho = unsafeProbe.headers.get("x-request-id") ?? "";
  record(
    "H",
    "unsafe x-request-id sanitized (no control/unsafe chars)",
    unsafeEcho.length > 0 && !/[^\x21-\x7E]/.test(unsafeEcho) && !unsafeEcho.includes(" ") && !unsafeEcho.includes("!"),
    `echo=${unsafeEcho}`
  );

  const missingProbe = await api("/api/demo/ops/trace", { token });
  const missingEcho = missingProbe.headers.get("x-request-id") ?? "";
  record(
    "H",
    "missing x-request-id -> generated UUID echoed",
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(missingEcho),
    `echo=${missingEcho.slice(0, 13)}...`
  );

  // I. Plugin rollback scenario twice in a row.
  const pluginSurface = await api("/api/plugins-demo/");
  record(
    "I",
    "demo plugin reports activated=true independent of witness traffic (EXPR N1)",
    pluginSurface.status === 200 && pluginSurface.body?.lifecycle?.activated === true,
    `activated=${pluginSurface.body?.lifecycle?.activated}`
  );

  const rollbackResults = [];

  for (const run of [1, 2]) {
    const response = await api("/api/plugins-demo/scenarios/rollback", { method: "POST", token });
    const checks = response.body?.evidence?.checks ?? [];
    const allChecksOk = checks.length > 0 && checks.every(check => check.ok === true);
    rollbackResults.push(response.status === 200 && response.body?.ok === true && allChecksOk);
    record(
      "I",
      `rollback scenario run ${run} of 2 -> per-run proofs ok`,
      rollbackResults[run - 1],
      `HTTP ${response.status} ok=${response.body?.ok} exit=${response.body?.exitCode} checks=${checks.filter(c => c.ok).length}/${checks.length}`
    );
  }

  record(
    "I",
    "rollback repeatable: both consecutive runs ok",
    rollbackResults.every(Boolean),
    `run1=${rollbackResults[0]} run2=${rollbackResults[1]}`
  );

  finish();
}

async function runWebSocketSuite(token) {
  const socket = openSocket(token);

  try {
    await connectOnce(socket, 6000, "authenticated WS connect");
    record("F", "WS connect with JWT -> open", true, "handshake accepted");
  } catch (error) {
    record("F", "WS connect with JWT -> open", false, error.message);
    finish();
    return;
  }

  // Tick within one cron window, fresh on arrival.
  let tick;

  try {
    tick = await waitForEvent(socket, CLOCK_TICK_EVENT, 13000, "WS scheduler tick");
    const ageMs = Date.now() - Date.parse(tick.recordedAt ?? tick.ts);
    record("F", "WS scheduler tick arrives fresh (< 11s)", ageMs >= 0 && ageMs < 11000, `age=${Math.round(ageMs)}ms`);
  } catch (error) {
    record("F", "WS scheduler tick arrives fresh (< 11s)", false, error.message);
  }

  // EventBus preset over WS: arm listener before triggering.
  const delivery = waitForEvent(socket, EVENT_BUS_EVENT, 8000, "WS EventBus message");
  await api("/api/demo/events/greeting", { method: "POST", token });

  try {
    const message = await delivery;
    record("F", "WS EventBus relay (preset greeting)", message.presetId === "greeting", `presetId=${message.presetId}`);
  } catch (error) {
    record("F", "WS EventBus relay (preset greeting)", false, error.message);
  }

  // Dedup rule (EX2 pre-acceptance item 2): the WS frame and the polled
  // snapshot carry the same isoTime, so the UI merge keys both transports
  // onto one entry and the websocket copy wins the label.
  if (tick) {
    const snapshot = await api("/api/demo/live-demo", { token });
    const isoTime = tick.isoTime ?? tick.recordedAt ?? tick.ts;
    const matches = (snapshot.body?.scheduler?.recentTicks ?? []).filter(
      entry => entry.isoTime === isoTime || entry.recordedAt === isoTime
    );
    record(
      "F",
      "tick dedup key matches polled snapshot entry (WS wins label)",
      matches.length === 1,
      `isoTime=${isoTime} matches=${matches.length}`
    );
  }

  closeQuietly(socket);

  // Missing token rejected.
  const missingSocket = openSocket(null);

  try {
    await connectOnce(missingSocket, 5000, "missing-token handshake");
    record("F", "WS handshake without token rejected", false, "handshake was NOT rejected");
  } catch (error) {
    record("F", "WS handshake without token rejected", /Unauthorized/i.test(error.message), `error=${error.message}`);
  }

  closeQuietly(missingSocket);

  // Invalid token rejected.
  const badSocket = openSocket("ap9-not-a-valid-token");

  try {
    await connectOnce(badSocket, 5000, "invalid-token handshake");
    record("F", "WS handshake with invalid token rejected", false, "handshake was NOT rejected");
  } catch (error) {
    record("F", "WS handshake with invalid token rejected", /Forbidden/i.test(error.message), `error=${error.message}`);
  }

  closeQuietly(badSocket);

  // Rate-limit fall: flood crosses maxMessagesPerSocket (20/15s, action
  // disconnect). Either the relayed ratelimited event or the forced
  // disconnect proves the limit fired.
  const floodSocket = openSocket(token);

  try {
    await connectOnce(floodSocket, 6000, "flood WS connect");
    const outcome = new Promise(resolvePromise => {
      floodSocket.once(RATE_LIMITED_EVENT, () => resolvePromise("ratelimited-event"));
      floodSocket.once("disconnect", reason => resolvePromise(`disconnect:${reason}`));
    });

    for (let index = 0; index < 30; index += 1) {
      floodSocket.emit(FLOOD_EVENT, { burst: "ap9-smoke", index });
    }

    const fired = await withTimeout(outcome, 12000, "rate-limit fall");
    record("F", "WS rate-limit fall (flood crosses budget)", true, `outcome=${fired}`);
  } catch (error) {
    record("F", "WS rate-limit fall (flood crosses budget)", false, error.message);
  }

  closeQuietly(floodSocket);

  // The rate-limit window must not leak into later suites: give it a beat.
  await sleep(500);
}

async function runOpsSuite(token) {
  const healthOk = await api("/api/__health", { token });
  record("G", "GET /__health -> 200", healthOk.status === 200, `HTTP ${healthOk.status}`);

  const contributors = JSON.stringify(healthOk.body ?? {});
  record(
    "G",
    "/__health lists demo HealthContributors",
    contributors.includes("demoPaymentGateway"),
    "demoPaymentGateway present"
  );

  await api("/api/demo/ops/readiness", { body: { mode: "fail" }, method: "POST", token });
  const health503 = await api("/api/__health", { token });
  record(
    "G",
    "armed fail contributor -> /__health 503",
    health503.status === 503 && JSON.stringify(health503.body).includes("demoPaymentGateway"),
    `HTTP ${health503.status}`
  );

  await api("/api/demo/ops/readiness", { body: { mode: "healthy" }, method: "POST", token });
  const healthBack = await api("/api/__health", { token });
  record("G", "restored healthy -> /__health 200", healthBack.status === 200, `HTTP ${healthBack.status}`);

  const services = await api("/api/__services", { token });
  record(
    "G",
    "GET /__services -> 200 with entries",
    services.status === 200 && (services.body?.services?.length ?? 0) > 0,
    `HTTP ${services.status} count=${services.body?.services?.length}`
  );

  // EXPV-2: the plugin marks its witness service ready via the registry
  // owner rule, so the ops view never shows a permanently starting service.
  const witness = (services.body?.services ?? []).find(entry => entry.name === "pluginDemoWitness");
  record(
    "G",
    "pluginDemoWitness reaches status ready",
    witness?.status === "ready",
    `status=${witness?.status ?? "absent"}`
  );
  record(
    "G",
    "/__services redacts instances (metadata only)",
    !JSON.stringify(services.body ?? {}).includes("constructor"),
    "no instance leakage"
  );

  const levelBefore = await api("/api/__loglevel", { token });
  const baseline = levelBefore.body?.application ?? "info";
  record("G", "GET /__loglevel reports baseline level", typeof baseline === "string", `level=${baseline}`);

  const putDebug = await api("/api/__loglevel", { body: { level: "debug" }, method: "PUT", token });
  const levelDebug = await api("/api/__loglevel", { token });
  record(
    "G",
    "PUT /__loglevel debug -> GET reports debug (roundtrip)",
    putDebug.status === 200 && String(levelDebug.body?.application).toLowerCase() === "debug",
    `put=${putDebug.status} get=${levelDebug.body?.application}`
  );

  const badLevel = await api("/api/__loglevel", { body: { level: "loud" }, method: "PUT", token });
  record("G", "PUT /__loglevel invalid level -> 400", badLevel.status === 400, `HTTP ${badLevel.status}`);

  await api("/api/__loglevel", { body: { level: baseline }, method: "PUT", token });
  const levelRestored = await api("/api/__loglevel", { token });
  record(
    "G",
    "PUT /__loglevel restores baseline",
    String(levelRestored.body?.application).toLowerCase() === String(baseline).toLowerCase(),
    `level=${levelRestored.body?.application}`
  );
}

function finish() {
  const failures = results.filter(entry => !entry.ok);
  const groups = [...new Set(results.map(entry => entry.group))].sort();

  console.log("");
  console.log("SMOKE CHECKLIST");

  for (const group of groups) {
    const entries = results.filter(entry => entry.group === group);
    const okCount = entries.filter(entry => entry.ok).length;
    console.log(`  group ${group}: ${okCount}/${entries.length} ok`);
  }

  console.log(`TOTAL: ${results.length - failures.length}/${results.length} checks passed`);

  if (failures.length > 0) {
    console.log("");
    console.log("FAILED CHECKS:");

    for (const failure of failures) {
      console.log(`  [${failure.group}] ${failure.name}${failure.detail ? ` :: ${failure.detail}` : ""}`);
    }

    process.exit(1);
  }

  process.exit(0);
}

main().catch(error => {
  console.error(`[smoke] UNHANDLED: ${error instanceof Error ? error.stack : String(error)}`);
  process.exit(1);
});
