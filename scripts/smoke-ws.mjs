#!/usr/bin/env node
// Live WebSocket bridge smoke test (EXPSTO-EX2).
//
// Proves the end-to-end path with a real socket.io-client:
//   login (Basic) -> JWT -> WS connect -> scheduler tick (age < 11s)
//   -> EventBus preset message over WS -> bad-token handshakes rejected.
//
// Rejection reasons (missing_token / invalid_token) are verified against the
// structured server log lines written by the live demo socket bridge, which
// mirrors the framework's expresto-server.websocket.error events.
//
// Usage: node scripts/smoke-ws.mjs [--base-url http://127.0.0.1:3100]
//        [--log-path logs/application.log] [--username demo] [--password ...]

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { io } from "socket.io-client";

const CLOCK_TICK_EVENT = "expresto-examples.live.clock-tick";
const EVENT_BUS_EVENT = "expresto-examples.live.eventbus-message";

function parseArgs(argv) {
  const args = {
    baseUrl: "http://127.0.0.1:3100",
    logPath: "logs/application.log",
    password: "showcase-2026!",
    username: "demo"
  };

  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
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
  console.log(`[smoke-ws] ${message}`);
}

function fail(message) {
  console.error(`[smoke-ws] FAIL: ${message}`);
  process.exit(1);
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
      socket.once("disconnect", reason => reject(new Error(`Socket disconnected (${reason})`)));
    }),
    ms,
    label
  );
}

function readLogCandidates() {
  const candidates = [
    args.logPath,
    "apps/server/logs/application.log",
    "logs/application.log"
  ];

  return [...new Set(candidates.map(candidate => resolve(candidate)))];
}

function findRecentRejectionReason(reason, sinceIso) {
  for (const logPath of readLogCandidates()) {
    let text;

    try {
      text = readFileSync(logPath, "utf8");
    } catch {
      continue;
    }

    for (const line of text.split("\n")) {
      if (!line.includes("Live demo socket handshake rejected")) {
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

      if (JSON.stringify(parsed.data ?? "").includes(`"reason":"${reason}"`)) {
        return logPath;
      }
    }
  }

  return null;
}

function assertLogReason(reason, label, sinceIso) {
  const logPath = findRecentRejectionReason(reason, sinceIso);

  if (!logPath) {
    fail(
      `${label}: no structured log line with reason "${reason}" found in the live demo socket bridge log candidates.`
    );
  }

  step(`Log proof OK: reason "${reason}" recorded for ${label} in ${logPath}.`);
}

async function main() {
  const token = await login();

  // 1. Authenticated handshake plus live relay.
  const socket = openSocket(token);

  await connectOnce(socket, 5000, "authenticated WS connect");
  step("WS connect OK (JWT accepted by the framework handshake).");

  // 2. Scheduler tick within one cron window, fresh on arrival.
  const tick = await waitForEvent(socket, CLOCK_TICK_EVENT, 12000, "scheduler clock tick");
  const tickAgeMs = Date.now() - Date.parse(tick.recordedAt ?? tick.ts);

  if (!(tickAgeMs >= 0 && tickAgeMs < 11000)) {
    fail(`Scheduler tick too stale on arrival: ${tickAgeMs}ms (limit 11000ms).`);
  }

  step(`Scheduler tick over WS OK: "${tick.summary}" (age ${tickAgeMs}ms < 11000ms).`);

  // 3. EventBus preset emitted through the protected API, received over WS.
  // The relayed frame can arrive before the HTTP response resolves, so the
  // listener is armed before the trigger is sent.
  const eventBusDelivery = waitForEvent(socket, EVENT_BUS_EVENT, 8000, "EventBus preset message");

  const emitResponse = await fetch(`${args.baseUrl}/api/demo/events/greeting`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!emitResponse.ok) {
    fail(`EventBus preset trigger failed with HTTP ${emitResponse.status}.`);
  }

  const eventBusMessage = await eventBusDelivery;

  if (eventBusMessage.presetId !== "greeting") {
    fail(`Expected EventBus preset "greeting" over WS, got "${eventBusMessage.presetId}".`);
  }

  step(`EventBus message over WS OK: "${eventBusMessage.summary}".`);

  socket.disconnect();

  // 4a. Missing token must be rejected with the documented reason.
  const missingTokenSocket = openSocket(null);

  const missingError = await connectOnce(missingTokenSocket, 5000, "missing-token handshake").then(
    () => fail("Handshake without a token was NOT rejected."),
    error => error
  );

  if (!/Unauthorized/i.test(missingError.message)) {
    fail(`Missing-token rejection carried unexpected error: ${missingError.message}`);
  }

  step(`Missing token rejected at handshake: "${missingError.message}".`);

  // 4b. Invalid token must be rejected with the documented reason.
  const badTokenSocket = openSocket("not-a-valid-token");

  const badError = await connectOnce(badTokenSocket, 5000, "invalid-token handshake").then(
    () => fail("Handshake with an invalid token was NOT rejected."),
    error => error
  );

  if (!/Forbidden/i.test(badError.message)) {
    fail(`Invalid-token rejection carried unexpected error: ${badError.message}`);
  }

  step(`Invalid token rejected at handshake: "${badError.message}".`);

  // Give the bridge a moment to flush its structured rejection log lines.
  await new Promise(resolvePromise => setTimeout(resolvePromise, 300));

  const rejectionSinceIso = new Date(startedAt).toISOString();
  assertLogReason("missing_token", "missing-token handshake", rejectionSinceIso);
  assertLogReason("invalid_token", "invalid-token handshake", rejectionSinceIso);

  step(`SMOKE OK: full live WebSocket bridge path verified in ${Date.now() - startedAt}ms.`);
}

main().catch(error => fail(error instanceof Error ? error.stack : String(error)));
