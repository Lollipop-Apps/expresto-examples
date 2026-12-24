# AP7 Live Demos

This branch starts the advanced runtime demo work with a first concrete slice:

- a live scheduler clock job that emits one backend event every ten seconds
- a shared live-demo snapshot endpoint at `GET /api/demo/live-demo`
- a backend feed that already combines scheduler ticks and EventBus messages
- a metrics preview that reads exported Prometheus lines from `__metrics`
- workspace pages for Scheduler and Metrics backed by real runtime data
- a WebSocket page that now exposes transport readiness and the shared backend
  feed while the dedicated live socket bridge is still the next step

## Current Server Pieces

- `apps/server/src/jobs/clockDemo.job.ts` emits the recurring clock-tick event
- `apps/server/src/lib/live-demo-runtime.ts` stores scheduler ticks, backend
  transport feed entries, metrics preview data, and websocket readiness
- `apps/server/src/controllers/demo.controller.ts` serves the live-demo snapshot

## Current Frontend Pieces

- `apps/web/src/lib/live-demo-runtime.ts` loads the shared live-demo snapshot
- `apps/web/src/features/hooks/useLiveDemoRuntime.ts` polls that endpoint and hands
  typed slices to the Scheduler, Metrics, and WebSocket page components

## Why WebSocket Is Not Fully Live Yet

The public Socket.IO accessor is already available: since `1.0.0-beta.1` the
runtime exposes `runtime.getSocketServer()`, which returns the shared
Socket.IO server after `runtime.app.listen(...)` when `websocket.enabled` is
`true` (and `undefined` before startup or with WebSockets disabled). This is
documented public API in the framework's `public-api.md`, and the current
`1.4.0-beta` dependency ships it.

So the remaining gap is not a missing framework hook but our own bridge
implementation:

- the backend feed already exists and is visible
- JWT transport expectations and socket path are visible
- the demo still has to attach listeners to `runtime.getSocketServer()` and
  forward scheduler ticks and EventBus messages to connected clients

That bridge is the dedicated next step on top of the shared backend feed and
is scheduled as its own follow-up work package (EX2).
