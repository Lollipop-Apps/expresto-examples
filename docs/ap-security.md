# Security Lab (EX3)

The Security page is a live lab for the expresto-server security hook
pipeline (ADR-014), resource authorization, and the WebSocket handshake
token sources. The WebSocket rate-limiting demo (ADR-015) lives on the
WebSocket page per Francesco's F5 verdict; both are delivered by this work
package and share the same evidence chain.

## What Runs End To End

- all four security pipeline hooks (`beforeAuth`, `afterAuth`,
  `beforeAuthorize`, `afterAuthorize`) are registered on the shared
  `hookManager` and record one execution trace per matched lab request
- the framework-internal `authenticate` stage is surfaced in the trace:
  synthesized on success (inside `afterAuth`) and on failure (from the
  decision event)
- the framework decision event `expresto-server.security.authorize` closes
  every traced request with `allowed`/`denied`, status, and error; the UI
  shows response status and hook decision side by side
- the `beforeAuthorize` hook carries a resource rule that denies
  `GET /api/demo/security/forbidden` with `HttpError(403)` before the
  controller runs, while `GET /api/demo/security/permitted` passes the full
  pipeline and answers 200
- four UI buttons drive real requests: permitted resource, forbidden
  resource, session with the valid token, and session with an invalid token;
  the Basic-auth login itself is traced as well
- `websocket.rateLimit` is active in the demo config
  (20 messages / 15000 ms / `disconnect`, plus `maxConnectionsPerIp: 10`);
  the flood button on the WebSocket page sends `maxMessagesPerSocket + 5`
  messages and crosses the limit inside one window
- the rate limit is enforced strictly after handshake authentication
  (ADR-015): only authenticated peers count, and the violating message is
  never relayed
- the edge-triggered `expresto-server.websocket.ratelimited` event is
  observable three ways: in the structured server log
  ("Live demo socket rate limited"), in the live-demo snapshot
  (`websocket.rateLimitedEvents`, `recentRateLimits`, and a `rate-limited`
  transport feed entry), and as a Socket.IO relay event
  (`expresto-examples.live.rate-limited`)
- the handshake token precedence (`auth.token`, `query.token`,
  `Authorization` header) is evaluated per real connection by the bridge and
  reported as `websocket.lastTokenSource`; the workspace client uses
  `auth.token`, and the Security page shows that live value next to the
  documented sources

## Current Server Pieces

- `apps/server/src/lib/security-demo.ts` registers the four pipeline hooks,
  the `beforeAuthorize` deny rule, and closes traces from the decision
  event; recording is scoped to `/api/auth/*` and `/api/demo/security/*`
  (except the snapshot route) so polling cannot feed its own trace
- `apps/server/src/controllers/security-demo.controller.ts` serves the lab
  snapshot (`GET /api/demo/security`, public) and the two demo resources
  (JWT-secured)
- `apps/server/src/lib/live-demo-socket-bridge.ts` additionally relays
  `expresto-server.websocket.ratelimited` into the UI feed, counts rejected
  handshakes only for `stage === "handshake"` (EX2 review N1), reports the
  handshake token source, and detaches all EventBus listeners on the
  `SHUTDOWN` lifecycle hook (EX2 review N2)
- `apps/server/config/middleware.config.json` configures the
  `websocket.rateLimit` block
- `content/preview/security.json` mirrors the same shapes for the static
  preview; preview demo calls and the flood button simulate the live
  outcomes deterministically

## Current Frontend Pieces

- `apps/web/src/lib/security-runtime.ts` loads the lab snapshot and executes
  the four demo calls (live HTTP or deterministic preview simulation)
- `apps/web/src/features/hooks/useSecurityRuntime.ts` owns polling and the
  post-call refresh chain
- `SecurityPage` renders the per-request pipeline trace (stage chips plus
  stage log), the response-status/decision comparison, the decision feed
  (`EventFeed` with an explicit `cap`), and the token source cards
- `WebSocketPage` shows the active rate-limit configuration, the flood
  button, and the ratelimited entries in the shared transport feed
- `apps/web/src/lib/live-demo-socket.ts` sends the flood burst
  (`expresto-examples.demo.flood`) and subscribes to the relay event

## Verification

`scripts/smoke-security.mjs` proves both halves:

- Section A (no server): bridge unit checks against a fake runtime -
  `stage=runtime` errors do not increment `rejectedHandshakes`,
  `stage=handshake` errors do (N1, both cases), the `SHUTDOWN` hook detaches
  every EventBus listener (N2), and the token source precedence resolves
  correctly
- Section B (started server): login trace allowed, permitted resource 200
  with the full five-stage trace, forbidden resource 403 denied at
  `beforeAuthorize`, invalid-token session denied with a failed
  `authenticate` stage, flood of 25 messages over a limit of 20 causing the
  server-side disconnect, and ratelimited evidence in snapshot plus
  structured log, with `lastTokenSource` reported as `auth.token`

```bash
npm run build && npm start        # terminal 1
node scripts/smoke-security.mjs   # terminal 2
node scripts/smoke-ws.mjs         # AP7 regression, still green
```
