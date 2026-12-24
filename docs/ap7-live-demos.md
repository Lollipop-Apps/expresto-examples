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
