#!/usr/bin/env node
// EXPSTO-EX4 smoke (Giovanni N1): rate-limit disconnect recovery.
//
// socket.io suppresses its automatic reconnect when the server force-closes
// a socket ("io server disconnect", the rate-limit action "disconnect").
// The web client compensates with exactly one guarded manual reconnect after
// windowMs + 2000ms (see apps/web/src/lib/live-demo-socket.ts). This smoke
// replays that recovery contract against the running server without any
// page reload and proves:
//
//   1. the flood crosses the limit and the server force-closes the socket
//      with reason "io server disconnect",
//   2. after windowMs + 2000ms a single manual socket.connect() reopens the
//      session (handshake auth works again, the window has reset),
//   3. the relayed clock-tick feed flows again on the recovered socket.
//
// reconnection is disabled on the test client so ONLY the manual recovery
// path can bring the socket back - mirroring "the client must recover".
//
// Usage: node scripts/smoke-ws-reconnect.mjs [user] [password] [baseUrl]

import { io } from "socket.io-client";

const BASE = process.argv[4] ?? "http://127.0.0.1:3100";
const USER = process.argv[2] ?? "demo";
const PASSWORD = process.argv[3] ?? "showcase-2026!";
const WINDOW_MS = 15000; // must match websocket.rateLimit.windowMs
const DAMPING_MS = WINDOW_MS + 2000;
const FLOOD_SIZE = 25; // > maxMessagesPerSocket (20)

let failures = 0;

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

async function login() {
  const basic = Buffer.from(`${USER}:${PASSWORD}`).toString("base64");
  const response = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}` }
  });

  if (!response.ok) {
    throw new Error(`login failed with ${response.status}`);
  }

  return (await response.json()).token;
}

function waitForTick(socket, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`no clock tick within ${timeoutMs}ms`));
    }, timeoutMs);

    socket.once("expresto-examples.live.clock-tick", payload => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

const token = await login();
console.log(`logged in against ${BASE}`);

const socket = io(BASE, {
  auth: { token },
  path: "/socket.io",
  reconnection: false, // only the manual recovery path may reconnect
  transports: ["websocket"]
});

// 1. initial connection + first relayed tick.
await new Promise((resolve, reject) => {
  socket.once("connect", resolve);
  socket.once("connect_error", reject);
});

console.log(`connected: ${socket.id}`);

const firstTick = await waitForTick(socket);

check(Boolean(firstTick), "relay clock-tick received on the initial socket");

// 2. flood past the limit -> forced server disconnect.
const disconnected = new Promise(resolve => {
  socket.once("disconnect", reason => resolve(reason));
});

for (let index = 0; index < FLOOD_SIZE; index += 1) {
  socket.emit("expresto-examples.demo.flood", { index });
}

const reason = await Promise.race([
  disconnected,
  sleep(8000).then(() => "<no disconnect>")
]);

check(reason === "io server disconnect", `flood force-closes the socket (reason: ${reason})`);

// 3. damped manual reconnect after the window reset (the client's contract).
console.log(`socket closed; damping ${DAMPING_MS}ms (window ${WINDOW_MS}ms + 2000ms margin) before ONE manual reconnect`);
await sleep(DAMPING_MS);

socket.connect();

const reconnected = await Promise.race([
  new Promise(resolve => {
    socket.once("connect", () => resolve(true));
  }),
  sleep(8000).then(() => false)
]);

check(reconnected === true, "single manual reconnect after the window succeeds (no reload)");

// 4. the tick feed flows again on the recovered socket.
let recoveredTick = null;

try {
  recoveredTick = await waitForTick(socket);
} catch (error) {
  console.log(String(error.message));
}

check(Boolean(recoveredTick), "relayed clock-tick feed runs again on the recovered socket");

socket.disconnect();

if (failures > 0) {
  console.error(`\nSMOKE FAILED: ${failures} check(s) failed`);
  process.exit(1);
}

console.log("\nSMOKE PASSED");
