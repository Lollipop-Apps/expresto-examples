# AP4 Frontend Navigation Notes

## Goal

Turn the AP3 protected shell into a real application workspace with:

- responsive navigation
- one shared page template for every feature
- clear loading, empty, and planned states
- a fixed visible application title

## Implemented Decisions

### 1. Fixed Application Title

The application title is now fixed to `expresto-examples`.

It is applied in three places:

- browser title
- login screen
- protected workspace header

### 2. Shared Feature Page Template

Each feature page now follows the same structure:

1. title and high-level status
2. feature overview
3. demo surface
4. code examples
5. documentation notes

This keeps later AP6 and AP7 pages consistent without redesigning the shell.

### 3. Code Examples In The UI

Every feature page shows code examples directly inside the UI.

Rules for AP4:

- the current implementation is always shown first
- variants are only shown when they explain the feature better
- planned pages still show the current repository implementation, for example their shared
  navigation registration

AP5 will later move this into a more reusable content and snippet system.

### 4. Responsive Navigation

Desktop:

- left-side feature navigation
- central feature page column
- right-side runtime and session rail

Mobile:

- feature navigation becomes a drawer
- the drawer is opened through the top-bar button
- the content column and the info rail stack vertically

### 5. Feature Coverage In AP4

The shell already includes page content for all planned feature entries.

Current stronger AP4 coverage:

- Overview
- Bootstrap & Configuration
- Controllers & Routing
- Security
- Event System
- Scheduler
- WebSocket

The remaining pages use the same template with current repository status, code examples, and
documentation notes until their dedicated implementation package is completed.

### 6. Page-Per-Component Structure (EXR Refactor)

The original shell rendered every feature demo inside one `renderFeatureDemo` if-chain with
twelve positional arguments. That chain is gone. The workspace is now structured as follows.

- `apps/web/src/features/pages/<page-id>/<Page>Page.tsx`: one component per feature page
  (overview, bootstrap, controllers, security, lifecycle-hooks, plugin-system, service-registry,
  event-system, scheduler, websocket, metrics, public-api, plus a generic fallback).
- `apps/web/src/features/pages/page-registry.ts`: maps `feature.id` to the page component and
  falls back to `GenericFeaturePage` for unknown ids.
- `apps/web/src/features/shell/ProtectedShell.tsx`: only application chrome, navigation, the
  page header, and the utility rail. It no longer contains page markup.
- `apps/web/src/features/hooks/`: the two typed data hooks `useCoreFeatureRuntime` and
  `useLiveDemoRuntime` own all runtime fetching and polling. Page components receive typed
  slices (`FeaturePageProps`) only. The live-demo hook contains a single transport seam: the
  later Socket.IO bridge (EX2) replaces the polling loop inside that hook, and no page
  component changes.
- `apps/web/src/features/widgets/`: the shared widget trio `StatusStrip` (status cards with
  live values), `EventFeed` (append-only capped feed, one entry with source and time), and
  `SnippetCard` (real repository code with a copy button), plus the `PageStatePanel` and
  `RuntimeStatePanel` helpers. Live and preview mode render the same trio; only the data
  source and the `LIVE`/`PREVIEW` source chip (derived from the runtime snapshot mode) differ.

Before/after equivalence of the refactor was proven with a server-side rendering harness that
rendered the old if-chain and the new page components with identical props across all pages
and all load states: the markup is byte-identical except for the added source chips.

## Result

AP4 establishes the stable frontend structure that later packages can fill with deeper runtime
demos without changing the overall user experience.
