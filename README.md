# expresto-examples

Example application for
[expresto-server](https://github.com/tmatzke1905/expresto-server).

This repository contains:

- a runnable demo application served by `expresto-server` (API + React app from one runtime)
- a committed static preview under `preview/index.html` that needs no setup
- the project plan in [roadmap.md](./roadmap.md)

## Requirements

- Node.js `22+`
- npm `11+`

Recommended:

- run `nvm use` in the repository because `.nvmrc` is pinned to Node.js `22`

## Quickstart: live mode

```bash
npm install
npm run build
npm run start
```

Open `http://127.0.0.1:3100` and sign in with the demo credentials shown on
the login screen:

- username: `demo`
- password: `showcase-2026!`

The login uses HTTP Basic Auth against `POST /api/auth/login`, the backend
issues a JWT, and the frontend restores the session through
`GET /api/auth/session`. Everything after that runs against the real runtime:
scheduler ticks, EventBus presets, the JWT-protected Socket.IO bridge, and
the ops endpoints.

## Quickstart: static preview

No server, no install:

- open [preview/index.html](./preview/index.html) directly (`file://`), or
- serve the folder statically, for example `python3 -m http.server 8080`
  inside `preview/` and open `http://127.0.0.1:8080/`.

Notes:

- the preview mirrors every feature page 1:1, including all live demo sections
- in preview mode there is no real backend runtime: every page replays data
  captured from a live server run (`scripts/capture-preview.mjs`), trigger
  buttons play the recorded sequences against local mock state, and simulated
  server mutations are marked with a **Simulated** chip
- the current data mode is always visible: topbar badge
  (`Repository Preview` vs `Live expresto-server Runtime`), `LIVE`/`PREVIEW`
  source chips on every live widget, and a hint on the login page
- the login accepts the same demo credentials and replays the recorded
  session
- Firefox opens the file directly; Chrome needs `--allow-file-access-from-files`
- run `npm run build` whenever UI code or the recorded data changed, and
  re-run `npm run capture:preview` after demo/framework/config changes
  (let the capture run at least 30 seconds so scheduler and EventBus activity
  is part of the recording; see [preview/README.md](./preview/README.md))

## Feature matrix

| Page | Focus | Live demo |
| ---- | ----- | --------- |
| Login | Basic Auth → JWT flow | token issue, wrong-credential error state |
| Overview | architecture and navigation | runtime info, links into every page |
| Bootstrap & Configuration | `createServer()`, JSON config, startup order | real system info and config echo |
| Controllers & Routing | controller shape, routes, security modes | public vs protected endpoint calls |
| Security | Basic, JWT, security hook pipeline | login trace, authorize decisions, rate-limit fall |
| Lifecycle Hooks | hook order and hook context | live hook log |
| Plugin System | real in-process plugin, rollback, graceful shutdown | lifecycle feed, rollback scenario, clustering config note |
| Service Registry | `dependsOn`, status events, health | status simulations, `services.status.changed` feed |
| Event System | EventBus presets and payloads | preset buttons fill the feed and the text field |
| Scheduler | cron jobs, timeout/retry/backoff | clock job every 10s, job event feed |
| WebSocket | JWT-protected Socket.IO | live ticks and EventBus messages, bad-token rejection |
| Metrics & Observability | Prometheus, structured logging, request IDs | live `http_requests_total`, request-ID echo |
| Public API & Contracts | stable surface as of `1.4.0-beta` | grounded export inventory, copy snippets |

## Smoke suite

`scripts/smoke.mjs` is a dependency-free Node script that validates the whole
feature surface against a running server:

```bash
npm run start          # in one shell
npm run smoke          # in another shell
```

It runs 32 checks in nine groups and prints a pass/fail checklist with a
non-zero exit code on the first failing group:

- A bootstrap/system info, B auth (Basic → JWT, wrong credentials 401),
  C protected/public routes, D EventBus presets → board entries,
  E scheduler feed (tick age < 11s), F WebSocket (connect, ticks, EventBus
  events, bad-token rejection, reconnect after token change), G ops console
  (`/__health` toggle, `/__services`, `/__loglevel` roundtrip),
  H request-ID echo and rate-limit fall, I plugin scenarios (rollback run
  twice back-to-back, activation flag).

Use `npm run smoke -- --base-url http://host:port` to test a remote instance.

## Full gate

The complete quality gate for a fresh checkout:

```bash
npm ci && npm run build && npm run check:structure && npm run smoke
```

`check:structure` also verifies snippet honesty (every quoted
"Current implementation" snippet occurs verbatim in its source file) and the
preview parity gate verifies all ten mocks and twelve pages stay consistent.

## Important Commands

```bash
npm run build
npm run build:web
npm run build:server
npm run build:preview
npm run start
npm run dev:web
npm run dev:server
npm run check:structure
npm run check:preview-parity
npm run capture:preview
npm run smoke
```

Committed build artifacts: `preview/` is the only build output tracked in
git; `apps/web/dist` and `apps/server/dist` are gitignored build outputs.

## Troubleshooting

- **Login returns 401**: the demo password is `showcase-2026!` (exclamation
  mark included). Wrong credentials are the intended 401 path.
- **Port 3100 busy**: stop the other listener or start with
  `PORT=3101 npm run start` and point the smoke suite at it
  (`npm run smoke -- --base-url http://127.0.0.1:3101`).
- **WebSocket checks fail with `auth-unauthorized`**: the WS bridge
  reconnects after a new login or token change; re-login if you replaced the
  server while the page was open.
- **Smoke group E fails (tick age)**: the scheduler clock job runs every ten
  seconds; a failed check usually means the server was not fully booted or
  the system clock jumped.
- **Preview pages show stale numbers**: the preview replays the committed
  capture; run `npm run capture:preview` against a live server (30+ seconds)
  and commit the refreshed `content/preview/*.json`.
- **Chrome refuses to open the preview from `file://`**: start it with
  `--allow-file-access-from-files` or serve `preview/` over a static HTTP
  server (recommended).
- **`check:preview-parity` complains about a missing mock**: one of the ten
  required files under `content/preview/` was deleted or renamed; restore it
  or update the required set in `scripts/check-preview-parity.mjs` together
  with the registry.

## Additional Documentation

- roadmap: [roadmap.md](./roadmap.md)
- QA closeout and Definition-of-Done evidence:
  [docs/ap9-qa.md](./docs/ap9-qa.md)
- AP1 foundation notes: [docs/ap1-foundation.md](./docs/ap1-foundation.md)
- AP2 bootstrap notes: [docs/ap2-bootstrap.md](./docs/ap2-bootstrap.md)
- AP3 auth-flow notes: [docs/ap3-auth-flow.md](./docs/ap3-auth-flow.md)
- AP4 frontend notes: [docs/ap4-frontend-navigation.md](./docs/ap4-frontend-navigation.md)
- AP5 content-system notes: [docs/ap5-content-system.md](./docs/ap5-content-system.md)
- AP6 core pages: [docs/ap6-core-pages.md](./docs/ap6-core-pages.md)
- AP7 live demos: [docs/ap7-live-demos.md](./docs/ap7-live-demos.md)
- security lab: [docs/ap-security.md](./docs/ap-security.md)
- plugin demo: [docs/ap8-plugin-demo.md](./docs/ap8-plugin-demo.md)
- public API reference: [docs/ap8-public-api.md](./docs/ap8-public-api.md)
