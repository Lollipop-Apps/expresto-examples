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
  `closed`, `error`), reconnects on token refresh, and labels every feed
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
