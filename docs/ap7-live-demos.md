# AP7 Live Demos

AP7 is complete: the live mode delivers scheduler ticks and EventBus messages
in real time over the public Socket.IO interface into the UI. No polling is
required for the live feed anymore; polling remains only as a labelled
fallback.

## What Runs End To End

- the scheduler clock job emits one backend clock-tick event every ten seconds
- the shared live-demo snapshot endpoint at `GET /api/demo/live-demo` still
  serves the polling fallback (scheduler state, backend feed, metrics preview,
  bridge state)
- the Socket.IO bridge relays scheduler ticks and EventBus preset messages
  from the runtime EventBus onto the framework's shared Socket.IO server,
  using only `runtime.getSocketServer()` after `runtime.app.listen(...)`
- the WebSocket handshake is JWT-protected by the framework; missing tokens
  are rejected with reason `missing_token`, invalid tokens with
  `invalid_token` (both surface in the structured application log through the
  bridge's `expresto-server.websocket.error` observer)
- the workspace shows the live socket connection state (`connecting`, `open`,
  `closed`, `error`), reconnects after a new login or token change (there is
  no token-refresh flow in the demo), and labels every feed
  entry with the transport it arrived on (`websocket` or `polling`)
- the static preview stays fully offline: it never calls the API and never
  opens a socket, and it is labelled as static preview data

## Current Server Pieces

- `apps/server/src/jobs/clockDemo.job.ts` emits the recurring clock-tick event
- `apps/server/src/lib/live-demo-events.ts` is the single source for the
  EventBus and Socket.IO event names shared by producers and relayers
- `apps/server/src/lib/live-demo-socket-bridge.ts` attaches after `listen`,
  forwards both demo events to all authenticated sockets, tracks connected
  clients, and logs documented handshake rejection reasons
- `apps/server/src/lib/live-demo-runtime.ts` stores the backend feed and
  reports the bridge state in the snapshot endpoint
- `apps/server/src/controllers/demo.controller.ts` serves the live-demo
  snapshot and the JWT-protected EventBus preset trigger
- `apps/server/config/middleware.config.json` enables `websocket.enabled`
  with the shared `/socket.io` path

## Current Frontend Pieces

- `apps/web/src/lib/live-demo-socket.ts` owns the one Socket.IO client
  session: JWT handshake auth, connection status, typed message delivery,
  and a hard stop in preview mode
- `apps/web/src/features/hooks/useLiveDemoRuntime.ts` is the transport seam:
  it opens the socket once the server advertises an attached bridge, merges
  socket messages with the polling snapshot, and labels both transports
- `apps/web/src/features/hooks/useCoreFeatureRuntime.ts` subscribes to the
  shared socket's EventBus messages and updates the visible text field and
  event history without a page reload
- page components are transport-agnostic; they consume typed slices only

## Verification

`scripts/smoke-ws.mjs` proves the full path with a real `socket.io-client`:
login with Basic credentials, JWT handshake, scheduler tick received over WS
with an arrival age below eleven seconds, a `greeting` EventBus preset
relayed over WS, and both bad-token handshakes rejected with their
documented reasons (verified against the structured log).

Run it against a started server:

```bash
npm run build && npm start   # terminal 1
node scripts/smoke-ws.mjs    # terminal 2
```

EX3 later extended this transport with the WebSocket rate-limit demo
(flood button, `expresto-server.websocket.ratelimited` relay, stage-scoped
handshake counting, and shutdown listener cleanup); see
`docs/ap-security.md`.

## EX4: Scheduler reliability and registry lifecycle

The scheduler page is now a reliability lab. Four jobs run on second-level
crons; the demo only shapes job bodies while the framework scheduler owns
timeout, retry, backoff, and the reentrancy guard.

- `flakyDemo` (15s cron) carries the documented per-job reliability block
  (`timeout: 2000`, `retry: 2`, `backoff: { mode: exponential, baseMs: 1000,
  maxMs: 4000 }`). Arm buttons on the page (`POST /api/demo/scheduler/arm`,
  JWT) set the next run to fail or hang; the live log then shows
  `scheduler.job.retry` with growing `delayMs` (1000, 2000), the exhausted
  `scheduler.job.error` with `attempts=3`, or per-attempt
  `scheduler.job.timeout` entries with `timeoutMs=2000`.
- `slowDemo` (2s cron) armed to a 9s run makes cron triggers collide with
  the per-job reentrancy guard: every collision emits
  `scheduler.job.skipped` with `reason=running` (the framework has no manual
  trigger API; a colliding cron trigger is the documented path to the guard).
- `contextDemo` proves all three job-context facets in one run: `ctx.logger`
  (verified through the JWT-protected `GET /api/__logs/application` tail),
  `ctx.config` (facets read inside the job, shipped in the emission), and
  `ctx.eventBus` (the received emission).
- `apps/server/src/lib/scheduler-demo.ts` listens to every
  `scheduler.job.*` and `services.status.changed` event and keeps a capped
  live event log with a dedicated status log; the bridge relays each entry
  as `expresto-examples.live.reliability` (best effort - the polling
  snapshot stays authoritative, see the rate-limit disconnect race).

The service registry page gained its lifecycle section (no separate page):
three demo services chained via `dependsOn` walk the real status machine via
`setStatus`. The broken-dependency run shows the fail-closed rule (the
blocked dependent is never started and reports a failing health detail),
every transition emits `expresto-server.services.status.changed`, and
`healthAll()` is rendered as a live table. The authenticated
`GET /__services` ops response is rendered next to its raw JSON body, both
from the same fetched object; without the JWT the endpoint answers 401.

EX4 also closed the two EX3 review findings on the WebSocket page. N1:
socket.io suppresses its automatic reconnect after a forced server
disconnect ("io server disconnect"), so `live-demo-socket.ts` now schedules
exactly one guarded manual reconnect `windowMs + 2000ms` after the
disconnect (the limit window resets at the disconnect); a loop guard keeps
the socket closed if the server force-closes again without a successful
connect in between. N2: the bridge snippet now shows the real inline handler
forms of the implementation instead of invented helper names.

## EX4 Verification

`scripts/smoke-scheduler-reliability.mjs` arms each mode against a running
server and asserts the event log: retry `delayMs` 1000 then 2000, exhausted
error with `attempts=3`, timeout entries with `timeoutMs=2000`, skipped with
`reason=running`, the fail-closed registry run (blocked service plus status
events), and the `[contextDemo]` lines in the JWT log tail.
`scripts/smoke-ws-reconnect.mjs` replays the N1 recovery contract with a
raw `socket.io-client` (auto-reconnect disabled): flood, forced disconnect,
single damped manual reconnect after 17s, tick feed flowing again - no page
reload involved.

```bash
node scripts/smoke-scheduler-reliability.mjs   # terminal 2, ~90s
node scripts/smoke-ws-reconnect.mjs            # terminal 2, ~50s
```

## EX5: Ops console on the Metrics & Observability page

The metrics page gained two live sections (no separate page, per the
Francesco verdict). The **Ops surface** section drives the framework ops
endpoints as one cockpit with the workspace JWT. The demo config ships
`ops.enabled=true` with `ops.secure="jwt"`, so the hardened policy from the
security chain is shown, not bypassed: every ops route (health, services,
routes, config, loglevel GET+PUT, logs) answers 401 without a bearer token,
and the page has a button that probes exactly that. The `/__metrics`
exposition is covered by the same policy: with the E7 hardening (framework
1.4.0, ADR-019) the ops security chain wraps it even though it is mounted
outside the contextRoot, so it answers 401 without a token and serves the
Prometheus text with one.

The readiness half of `/__health` is operable through two explicit
`addHealthContributor` probes registered by
`apps/server/src/lib/ops-console-demo.ts` (both visible in `dependencies`
with `source: "contributor"`):

- `demoPaymentGateway` armed as fail reports `ok: false`, which turns
  `/__health` into HTTP 503 with the name listed in
  `readiness.failedDependencies`, while `liveness.alive` stays true - a
  restart would not fix a failing payment provider.
- `demoSlowProbe` armed as hang never settles; its 300ms per-contributor
  timeout rates it failed with the timeout as detail, so `/__health` keeps
  answering instead of blocking on the probe (ADR-017).

The widget shows the full HTTP envelope (status code plus body) of the last
reads, so the 200 to 503 flip and back is directly visible before/after each
toggle. The services, routes and config widgets render the same live reads:
the config view proves the redaction rules (every `secret|password|token|key`
value plus all `auth.basic.users` entries masked to `***`), and the services
inventory proves instances are never serialized (metadata keys only).

The `/__loglevel` controller demonstrates the runtime change honestly: it
captures the configured level as a baseline, PUTs the selected level (the
only mutating ops endpoint, same fail-closed policy), shows the DEBUG line
of the trace handler appearing in the `GET /__logs/application` tail, and
restores the baseline via the auto-restore button so the demo never
destroys runtime state. The metrics table parses the Prometheus exposition
into rows (metric, type, labels, value) and auto-refreshes every five
seconds.

The **Request trace** section demonstrates structured logging: the widget
sends `x-request-id` in four variants (custom value, unsafe characters,
270-character overlong, missing header) to the JWT-protected
`GET /api/demo/ops/trace` and reads the echoed response header back. The
framework sanitizes with an allowlist (`A-Za-z0-9._~:@/+=-`) capped at 200
characters and falls back to a generated UUID when nothing usable remains
(`expresto/src/lib/request-context.ts`). The completion line
(`request completed`, module `http`) carries the `requestId` and the request
`duration`, and the widget filters the live log tail by the echoed id so
raw-versus-effective ids are traceable end to end. Note: control characters
cannot be sent through a browser `fetch` at all (illegal header bytes), so
the unsafe preset uses HTTP-legal characters that the allowlist still
rejects (space, `!`, `<`, `>`, `#`).

The bootstrap is the object form: `main.ts` loads
`apps/server/config/middleware.config.json`, injects absolute
`controllersPath` plus absolute job and plugin module paths, and hands the
resolved `AppConfig` straight to `createServer()`. Since the F2 fix
(framework 1.4.0) that is the documented way: `GET /__config` reads the
config from `app.locals.config` and only falls back to the framework config
singleton when nothing is mounted there. The earlier workaround - snapshotting
the resolved config to `apps/server/.runtime/middleware.resolved.json`
(gitignored) purely to initialize that singleton - is removed; the object
bootstrap answers 200 without it.

## EX5 Verification

`scripts/smoke-ops-console.mjs` runs against a started server (32 checks):
all eight ops paths - including the `/__metrics` route outside the
contextRoot - answer 401 without a token; both contributors are visible
as `source: contributor`; the fail mode flips `/__health` to 503 with the
name in `failedDependencies` and `liveness.alive: true`, healthy flips back
to 200; the hang mode answers with the `timed out after 300ms` detail; the
`/__loglevel` roundtrip proves DEBUG visible then suppressed again plus the
400 `INVALID_LOG_LEVEL` branch; the request-id probes verify the verbatim
echo, the stripped unsafe echo (`ex5!!<> trace #demo` to `ex5tracedemo`),
the 200-character cap, the UUID fallback, and the structured completion line
with `requestId` and `duration`; redaction asserts masked `auth.jwt.secret`
and `auth.basic.users` plus metadata-only `/__services` entries; `/__metrics`
serves `http_requests_total` and `process_*` metrics with the ops token.

```bash
node scripts/smoke-ops-console.mjs   # terminal 2, ~25s
```

## EXPV: Preview parity and mode display

The committed static preview (`preview/index.html`) is the showcase window:
it mirrors all twelve feature pages 1:1, including every live demo section
built in AP7/AP8 (security pipeline with the pluginWitness observer stage,
websocket rate-limit flood, scheduler reliability, registry lifecycle, ops
surface, plugin scenarios). The degradation rule per interaction class and
the capture workflow are documented in `preview/README.md`.

Key implementation points:

- every preview twin lives beside its live fetch path in
  `apps/web/src/lib/*-runtime.ts`, guarded by `isPreviewMode()`
  (38 call sites across 14 modules as of the AP9 closeout; the helper is the
  single place that decides preview vs live, no `file:`-protocol check
  survives outside the helper itself)
- simulated server mutations carry a `simulated: true` flag and render a
  **Simulated** chip (`source-chip.tsx`); the mode shows on three levels
  (topbar badge, widget source chips, login hint)
- the preview registry twin derives `healthAll` ok/detail from the same
  state machine as the server's `health()` (Giovanni EX4R N2), and
  `scripts/check-preview-parity.mjs` walks the startup simulation as an
  oracle for exactly that invariant (chained into `check:structure`)
- the preview request-id fallback generates a real UUIDv4, format-identical
  to the live server (Giovanni EX5R N3)
- the `/__config` panel explains the F2 read path (`app.locals.config` with
  singleton fallback) next to the redacted snapshot
- `scripts/capture-preview.mjs` recorded all `content/preview/*.json`
  mocks from a live run on 2026-12-24 (framework 1.4.0); re-run it
  after demo, framework, or config changes
