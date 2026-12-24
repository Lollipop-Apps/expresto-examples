# AP8 Plugin System Demo + Clustering Docs Card

AP8 (EXPSTO-EXP) closes the plugin coverage the stable gate requires: the demo
runtime now loads a genuine in-process `expresto-server` plugin, a dedicated
"Plugin System" page makes its lifecycle observable, and clustering stays a
documentation card because `websocket.enabled` and `cluster.enabled` exclude
each other at startup.

## What Runs End To End

- `apps/server/config/middleware.config.json` carries a `plugins` array; the
  loader finishes the plugin setup before `LifecycleHook.INITIALIZE` runs
  (documented in the framework's plugin-system.md).
- `apps/server/src/plugins/plugin-demo.plugin.ts` is the real plugin. It
  registers the `pluginDemoWitness` service (visible in the Service Registry
  page and authenticated `GET /__services`), mounts `GET /api/plugins-demo/`
  plus two JWT-protected scenario routes through `ctx.registerController`
  (visible in the route catalog and `GET /__routes` with source
  `plugin:plugin-demo`), subscribes to the
  `expresto-server.security.authorize` decision event, and returns a rollback
  cleanup function.
- Every Security lab decision now gains a `pluginWitness` stage on the
  Security page trace: the plugin relays lab-path decisions as
  `expresto-examples.plugin.authorize-witness`, and `security-demo.ts`
  records the relay on the still-open trace.
- The snapshot exposes `lifecycle.boot`: a first-occurrence ledger of the
  boot stages (`setup`, `service`, `controller`, `witness`, `initialize`,
  `startup`) with timestamps. `lifecycle.trace` is the live feed only - its
  40-entry ring rotates the boot entries out under authorize-witness traffic
  on any busy server, so the documented load order is proven at record time
  instead of being reconstructed from the ring (t_a86509f2). The Plugin
  System page renders the ledger as its "Boot order" card, and check A of
  `scripts/smoke-plugin-demo.mjs` reads it, which makes the smoke reliable in
  a suite run against one shared server.
- `apps/server/src/main.ts` rewrites plugin module paths to absolute paths in
  the resolved config snapshot (same rule as `controllersPath` and scheduler
  job modules) because local plugin paths resolve from the config file
  directory, which is `apps/server/.runtime/`.

## Scenario Evidence (real child processes)

Both scenario buttons spawn `apps/server/dist/plugins/plugin-scenario-runner.js`
as a separate `node` process through the plugin's own routes.

- `rollback`: boots a real `createServer()` with `[plugin-demo, broken-demo]`;
  the broken plugin registers a service and then throws. The runner asserts
  the documented rollback contract against the live process: startup aborts,
  cleanup runs in reverse plugin order, plugin services are removed from the
  registry, EventBus subscriptions are removed, nothing activates, and the
  scenario port is never bound. The shared internals module
  (`plugin-demo-internals.ts`) is the observation window because the loader's
  dynamic import resolves to the same ESM instance.
- `graceful`: spawns `plugin-worker.js` (a full runtime with the plugin),
  probes the plugin route over real HTTP, sends SIGTERM, and streams the
  register -> activate -> deactivate trace (SHUTDOWN hook, then
  ServiceRegistry `shutdown()`). The returned cleanup correctly does not run
  here - it is the startup-rollback path only.

## Clustering: Documentation Card, Not Demo

The Plugin System page carries the clustering section: the real config block
(`cluster.enabled`, `workers`, `respawn`, `maxRestarts`,
`workerShutdownTimeoutMs`), the primary/worker process model, and the hard
boundary from the framework's clustering.md: `websocket.enabled: true`
together with `cluster.enabled: true` is rejected at startup, and
`createServer()` never forks workers on its own - clustering is entered
through the packaged CLI bootstrap. The demo runtime is a single-process
`createServer()` boot with WebSockets, so an interactive multi-process demo
on one port would be dishonest. Ops and metrics behavior in cluster mode is
worker-local; the ops endpoints themselves are demonstrated on the Metrics &
Observability page and deliberately not duplicated here.

## Files

- server: `apps/server/src/plugins/plugin-demo.plugin.ts`,
  `plugin-demo-internals.ts`, `broken-demo.plugin.ts`,
  `plugin-scenario-runner.ts`, `plugin-worker.ts`;
  `plugins` block in `apps/server/config/middleware.config.json`;
  `resolvePluginModules` in `apps/server/src/main.ts`; `pluginWitness` stage
  in `apps/server/src/lib/security-demo.ts`; plugin routes in the
  `core-feature-demo.ts` catalog
- web: `apps/web/src/lib/plugin-demo-runtime.ts`,
  `apps/web/src/features/hooks/usePluginRuntime.ts`,
  `apps/web/src/features/pages/plugin-system/PluginSystemPage.tsx`
- content: `plugin-system` entries in `navigation.json` and
  `page-content.ts`, snippets `plugins.config-block`,
  `plugins.demo-plugin`, `plugins.rollback-scenario`,
  `plugins.scenario-client`, `contracts.clustering-config`, preview mock
  `content/preview/plugin-demo.json`, `pluginWitness` stages in the security
  preview data
- smoke: `scripts/smoke-plugin-demo.mjs`
