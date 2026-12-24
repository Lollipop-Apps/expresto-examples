# AP8 Public API & Contracts Reference Page

AP8 (EXPSTO-EX6) turns the example application into a reference project: a
new "Public API & Contracts" page documents the stable export surface of
`expresto-server@1.4.0` group by group, marks every name by its real
status, and anchors each authoring pattern in a snippet from this
repository's live implementation.

## Grounding Method

The page data in `content/features/public-api-surface.ts` was not written
from memory. Both sources were verified on 2026-12-24:

- the framework's `docs/public-api.md` (last updated 2026-12-24, stable list
  completed against the published 1.4.0 artifact) supplies the groups and the
  stable list; its rule is that anything not listed is internal.
- the installed artifact `node_modules/expresto-server@1.4.0` was parsed
  entry by entry from the `export { ... }` statement in `dist/index.d.ts`.

The cross-check is exact: all 72 export names of the artifact appear on the
page, and every entry marked `stable` is present in the artifact. Since the
2026-12-24 doc completion names all 72 exports in the stable list, every
export badge is `stable`; the only non-stable entry is
`runtime.getSocketServer()`, a runtime contract on the runtime object rather
than a package-root export.

## initConfig Status (flipped stable 2026-12-24)

Leo's release note said `initConfig` is publicly exported since the F2 fix.
The `1.4.0` npm artifact (published 2026-12-24) exports it (verified:
`import('expresto-server')` resolves `initConfig` to a `function`), and the
doc's stable list now names it as well (framework merge 44647b0, completing
the list against the artifact). By the page's rule - stable means named in
`public-api.md` AND present in the artifact - `initConfig` therefore carries
the `stable` badge in the bootstrap group. The same holds for the EventBus
types `AnyEventHandler` and `ListenerErrorPayload`, which the completed list
names explicitly next to `StandardEventPayload`.

## Page Structure

- Nine groups in `public-api.md` section order (bootstrap, hooks, events,
  services, plugins, errors, JWT, logging/request-context, config and
  authoring types), each entry carrying a `stable` / `runtime contract` badge
  plus its doc anchor. The `artifact-only` badge stays in the page vocabulary
  for future names that ship before the doc list catches up; currently no
  entry uses it.
- "What changed since 1.0.0-beta": a seven-row release-delta table backed by
  `docs/releases.md` (WebSocket accessor in 1.0.0-beta.1, plugins plus
  clustering on the 1.1.0-beta line, scheduler reliability, registry
  lifecycle, ops plus security hooks, WebSocket rate limiting plus structured
  logging in 1.4.0-beta, and the 1.4.0 stable promotion).
- Three boundary cards: the ops endpoints (`/__health`, `/__services`,
  `/__loglevel`, `/__metrics`, `/__routes`, `/__config`, `/__logs`) are
  documented by reference to the Metrics & Observability page, the plugin
  witness by reference to the Plugin System page, and the
  `cluster.enabled` + `websocket.enabled` startup rejection is stated plainly
  (verified against the installed runtime's cluster guard).
- The page fetches nothing, so live and preview mode render identical
  content.

## Authoring Snippets (real files only)

Every category shows code from a real file, with the path in the snippet
header:

| Category | Snippet | Real file |
| -------- | ------- | --------- |
| Controller | `public-api.controller-file` (verbatim full file) | `apps/server/src/controllers/system.controller.ts` |
| Scheduler job | `public-api.job-file` (verbatim full file) | `apps/server/src/jobs/clockDemo.job.ts` |
| Lifecycle hook | `hooks.registration` (excerpt) | `apps/server/src/lib/core-feature-demo.ts` |
| Registered service | `services.registry` (excerpt) | `apps/server/src/lib/core-feature-demo.ts` |
| Plugin | `plugins.demo-plugin` (excerpt) | `apps/server/src/plugins/plugin-demo.plugin.ts` |

The two full-file copies are byte-identical (`cmp` verified). The excerpts
are verbatim line ranges of their real files; the plugin system is supported
since 1.1.0-beta and its full demo surface lives on the Plugin System page.

## Touched Files

- `content/features/public-api-surface.ts` (new): grounded export-surface
  data, release deltas, boundary cards.
- `apps/web/src/features/pages/public-api/PublicApiPage.tsx`: static
  reference renderer replacing the planned-page stub.
- `content/features/navigation.json`: `public-api` moved from `planned` to
  `implemented`.
- `content/features/page-content.ts`: authored descriptor with the five
  authoring snippets and three doc references.
- `content/snippets/snippet-registry.ts` plus
  `content/snippets/server/system-controller-full.ts` and
  `content/snippets/server/clock-demo-job-full.ts`: two new verbatim
  snippets.
- `roadmap.md`: AP8 marked implemented.
