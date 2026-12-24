// Grounded reference data for the Public API & Contracts page (AP8 / EX6).
//
// Sources, both verified on 2026-12-24:
//   1. The framework doc docs/public-api.md (last updated 2026-12-24, stable
//      list completed against the published 1.4.0 artifact) in the
//      expresto-server repository defines the supported v1.x surface. Its rule:
//      anything not listed there is internal.
//   2. The installed npm artifact node_modules/expresto-server@1.4.0,
//      whose dist/index.d.ts export statement was parsed entry by entry.
//
// Status semantics used below:
//   "stable"     - named in public-api.md AND present in the installed artifact
//   "contract"   - a documented method on a runtime object, not a package-root export
//   "undocumented" - present in the installed artifact but not named in the doc's
//                    stable list, so it carries no v1.x stability promise yet
//   "pending"    - public on framework main but missing from the installed
//                    artifact (and from the doc), awaiting the next publish

export type PublicApiEntryStatus = "contract" | "pending" | "stable" | "undocumented";

export type PublicApiEntry = {
  kind: "type" | "value";
  name: string;
  note?: string;
  status: PublicApiEntryStatus;
};

export type PublicApiGroup = {
  docSection: string;
  entries: PublicApiEntry[];
  summary: string;
  title: string;
};

export const PUBLIC_API_PACKAGE_VERSION = "1.4.0";

export const PUBLIC_API_SURFACE_NOTE =
  "Everything on this page is derived from the framework's public-api.md and cross-checked against the installed npm artifact. The doc rule is strict: any name not in the stable list is internal, and importing internal names is unsupported in v1.x.";

export const publicApiGroups: PublicApiGroup[] = [
  {
    title: "Runtime bootstrap",
    docSection: "Runtime Bootstrap",
    summary:
      "createServer() assembles the runtime from a JSON config path or an AppConfig object but never calls listen() for you. Plugins finish loading before LifecycleHook.INITIALIZE; a setup failure rolls back every plugin registration.",
    entries: [
      { name: "createServer", kind: "value", status: "stable", note: "returns app, config, logger, hookManager, eventBus, services, getSocketServer()" },
      { name: "ExprestoRuntime", kind: "type", status: "stable" },
      { name: "runtime.getSocketServer()", kind: "value", status: "contract", note: "the Socket.IO server after listen when websocket.enabled=true, otherwise undefined; same instance for the runtime lifetime" },
      { name: "initConfig", kind: "value", status: "stable", note: "made an artifact export by the F2 /__config fix and named in the doc's stable list since the 2026-12-24 doc completion" }
    ]
  },
  {
    title: "Hooks",
    docSection: "Hook API",
    summary:
      "The shared hookManager plus an isolated HookManager class. Lifecycle hooks cover initialize, startup, preInit, customMiddleware, postInit, shutdown, security; the request-scoped security pipeline (beforeAuth, afterAuth, beforeAuthorize, afterAuthorize) fails closed with 401/403.",
    entries: [
      { name: "HookManager", kind: "value", status: "stable" },
      { name: "hookManager", kind: "value", status: "stable", note: "the shared instance used by bootstrap and shutdown" },
      { name: "LifecycleHook", kind: "value", status: "stable" },
      { name: "HookContext", kind: "type", status: "stable", note: "carries response as well on the security pipeline hooks" }
    ]
  },
  {
    title: "Events",
    docSection: "Event API",
    summary:
      "EventBus with on/once/onAny/onNamespace/off/emit/emitAsync; a throwing listener produces expresto-server.eventbus.listener_error instead of breaking the emission.",
    entries: [
      { name: "EventBus", kind: "value", status: "stable" },
      { name: "createEventPayload", kind: "value", status: "stable", note: "builds the standard payload shape used by framework events" },
      { name: "EventBusOptions", kind: "type", status: "stable" },
      { name: "EventHandler", kind: "type", status: "stable" },
      { name: "StableEventBus", kind: "type", status: "stable" },
      { name: "StandardEventPayload", kind: "type", status: "stable", note: "named in the doc's stable event API list and used in its example" },
      { name: "ListenerErrorPayload", kind: "type", status: "stable", note: "named in the doc's stable event API list since the 2026-12-24 doc completion" },
      { name: "AnyEventHandler", kind: "type", status: "stable", note: "named in the doc's stable event API list since the 2026-12-24 doc completion" }
    ]
  },
  {
    title: "Services",
    docSection: "Service API",
    summary:
      "ServiceRegistry is the single stable service export (register/set/get/has/remove/delete/list/getAll/shutdownAll); the lifecycle contract (dependsOn fail-closed, status tracking, health reporting) arrived with 1.4.0-beta.",
    entries: [
      { name: "ServiceRegistry", kind: "value", status: "stable" },
      { name: "ServiceStatus", kind: "type", status: "stable" },
      { name: "ServiceRegisterOptions", kind: "type", status: "stable" },
      { name: "ServiceHealthResult", kind: "type", status: "stable" },
      { name: "ServiceHealthReport", kind: "type", status: "stable" },
      { name: "ServiceStatusInfo", kind: "type", status: "stable" },
      { name: "HealthContributor", kind: "type", status: "stable" },
      { name: "HealthContributorOptions", kind: "type", status: "stable" }
    ]
  },
  {
    title: "Plugins",
    docSection: "Plugin API",
    summary:
      "Supported since 1.1.0-beta (first installable from 1.1.0-beta.1). Plugins load in config.plugins order before LifecycleHook.INITIALIZE; setup failure rolls back services, hooks, event subscriptions, and controller registrations.",
    entries: [
      { name: "ExprestoPlugin", kind: "type", status: "stable" },
      { name: "ExprestoPluginCleanup", kind: "type", status: "stable" },
      { name: "ExprestoPluginContext", kind: "type", status: "stable", note: "name, options, config, logger, eventBus, services, hooks, registerService(), registerController()" },
      { name: "ExprestoPluginSetupResult", kind: "type", status: "stable" },
      { name: "PluginHookAccess", kind: "type", status: "stable" },
      { name: "PluginServiceAccess", kind: "type", status: "stable" },
      { name: "PluginConfig", kind: "type", status: "stable" }
    ]
  },
  {
    title: "Errors",
    docSection: "Error API",
    summary:
      "HTTP-aware failures for controllers and hooks: the error handler maps the status, and AppError carries an optional code and details envelope.",
    entries: [
      { name: "AppError", kind: "value", status: "stable" },
      { name: "HttpError", kind: "value", status: "stable" },
      { name: "BadRequestError", kind: "value", status: "stable" },
      { name: "UnauthorizedError", kind: "value", status: "stable" },
      { name: "ForbiddenError", kind: "value", status: "stable" },
      { name: "NotFoundError", kind: "value", status: "stable" },
      { name: "ConflictError", kind: "value", status: "stable" },
      { name: "InternalServerError", kind: "value", status: "stable" }
    ]
  },
  {
    title: "JWT helpers",
    docSection: "JWT Helper API",
    summary:
      "The same signing and verification primitives the framework's own auth middleware uses, exposed for custom token flows.",
    entries: [
      { name: "signToken", kind: "value", status: "stable" },
      { name: "verifyToken", kind: "value", status: "stable" },
      { name: "SupportedHmacAlg", kind: "type", status: "stable", note: "HS256, HS384, HS512" }
    ]
  },
  {
    title: "Logging & request context",
    docSection: "Logging API",
    summary:
      "Structured logging with requestId, service, module, and duration fields (1.4.0-beta). The framework always sanitises or generates x-request-id, echoes it as a response header, and writes one request-completed line with duration per request.",
    entries: [
      { name: "createStructuredLogger", kind: "value", status: "stable", note: "wraps a log4js logger; .child() derives additional defaults" },
      { name: "buildStructuredPayload", kind: "value", status: "stable" },
      { name: "getRequestId", kind: "value", status: "stable" },
      { name: "resolveRequestId", kind: "value", status: "stable", note: "the same sanitise-or-generate logic the middleware runs" },
      { name: "REQUEST_ID_HEADER", kind: "value", status: "stable", note: "x-request-id" },
      { name: "MAX_REQUEST_ID_LENGTH", kind: "value", status: "stable", note: "200" },
      { name: "LogFields", kind: "type", status: "stable" },
      { name: "StructuredLogger", kind: "type", status: "stable" },
      { name: "RequestWithId", kind: "type", status: "stable" }
    ]
  },
  {
    title: "Config & authoring types",
    docSection: "Authoring Types and Runtime Contracts",
    summary:
      "The configuration schema (middleware.config.schema.json) plus the module shapes you author against: controllers, scheduler jobs, lock providers, and the typed request/response surface. PluginConfig and ExprestoRuntime are listed in this doc section as well and appear in their functional groups above.",
    entries: [
      { name: "AppConfig", kind: "type", status: "stable" },
      { name: "AuthConfig", kind: "type", status: "stable" },
      { name: "ClusterConfig", kind: "type", status: "stable" },
      { name: "OpsConfig", kind: "type", status: "stable" },
      { name: "SchedulerConfig", kind: "type", status: "stable" },
      { name: "SchedulerJobConfig", kind: "type", status: "stable" },
      { name: "SchedulerJobBackoffConfig", kind: "type", status: "stable", note: "retry is required whenever backoff is configured" },
      { name: "SchedulerBackoffMode", kind: "type", status: "stable", note: "fixed | exponential" },
      { name: "SchedulerLockProvider", kind: "type", status: "stable" },
      { name: "SchedulerMode", kind: "type", status: "stable", note: "attached | standalone" },
      { name: "SchedulerModule", kind: "type", status: "stable", note: "job contract run(ctx, options) with the full HookContext" },
      { name: "WebsocketConfig", kind: "type", status: "stable" },
      { name: "WebsocketRateLimitConfig", kind: "type", status: "stable" },
      { name: "ControllerDefinition", kind: "type", status: "stable" },
      { name: "ControllerHandler", kind: "type", status: "stable" },
      { name: "HttpMethod", kind: "type", status: "stable" },
      { name: "SecurityMode", kind: "type", status: "stable" },
      { name: "ExtRequest", kind: "type", status: "stable" },
      { name: "ExtResponse", kind: "type", status: "stable" },
      { name: "ExtHandler", kind: "type", status: "stable" },
      { name: "ExtNext", kind: "type", status: "stable" },
      { name: "AppLogger", kind: "type", status: "stable" }
    ]
  }
];

export type ReleaseDelta = {
  version: string;
  text: string;
};

// Release-notes view since 1.0.0-beta, each bullet backed by docs/releases.md.
export const releaseDeltasSinceFirstBeta: ReleaseDelta[] = [
  {
    version: "1.0.0-beta.1",
    text: "Supported WebSocket extension API: ExprestoRuntime.getSocketServer() plus the documented pre-listen, post-listen, and disabled timing rules (Package 4)."
  },
  {
    version: "1.1.0-beta / .1",
    text: "Supported plugin system (plugins config, ordered loading before LifecycleHook.INITIALIZE, rollback of every registration on setup failure) and the clustered primary/worker bootstrap through the bundled CLI (Packages 2 and 3); the plugin-capable surface became installable with 1.1.0-beta.1."
  },
  {
    version: "1.4.0-beta",
    text: "Scheduler reliability: per-job timeout, retry with fixed or exponential backoff, job.timeout and job.retry events, and provider_error leader-lock handling (Package 5, ADR-011)."
  },
  {
    version: "1.4.0-beta",
    text: "Service registry lifecycle: dependsOn with fail-closed startup resolution, status tracking with expresto-server.services.status.changed, and healthAll() over optional health() methods (ADR-012)."
  },
  {
    version: "1.4.0-beta",
    text: "Operations and security hardening: health contributor contract on the registry, /__services detail, runtime GET/PUT /__loglevel, optional per-contributor health timeout (ADR-013, ADR-017), plus the fail-closed security hook pipeline beforeAuth/afterAuth/beforeAuthorize/afterAuthorize (ADR-014)."
  },
  {
    version: "1.4.0-beta",
    text: "WebSocket rate limiting via websocket.rateLimit with the expresto-server.websocket.ratelimited event (ADR-015), and structured logging with requestId/service/module/duration, a sanitised-and-echoed x-request-id, and per-request completion lines (EXPSTO-6)."
  },
  {
    version: "1.4.0",
    text: "First stable release (npm latest, published 2026-12-24): everything from 1.4.0-beta plus shutdown hygiene (F1), the /__config object-bootstrap fallback (F2) that also made initConfig an artifact export, dependency-floor gates, the pentest hardening round (socket-address WS rate-limit buckets with opt-in trustProxy, /__metrics behind the ops.secure chain), and the tsconfig tests/tmp exclusion (N1)."
  }
];

export type ApiBoundaryCard = {
  label: string;
  note: string;
};

// Honest scope cards: surfaces this page documents by reference instead of
// duplicating, plus the hard runtime boundaries (Leo 24.12. review notes).
export const apiBoundaryCards: ApiBoundaryCard[] = [
  {
    label: "Ops endpoints live on the Metrics page",
    note: "GET /__health (liveness plus readiness, 503 on a sick dependency), /__services, GET/PUT /__loglevel (runtime-only), /__metrics, /__routes, /__config, and /__logs are demonstrated live on the Metrics & Observability page. The ops surface is fail-closed without a token (since framework 1.4.0 this covers /__metrics too, E7/ADR-019) and its redaction never serialises service instances. Since the F2 fix, /__config also answers 200 for createServer(AppConfig) object bootstraps, not just singleton configs."
  },
  {
    label: "Plugin surface lives on the Plugin System page",
    note: "The plugin API in the group above is exercised by the runtime's own plugin: the pluginDemoWitness service, GET /api/plugins-demo/, the expresto-server.security.authorize subscription, and the rollback and graceful-shutdown scenarios all run on the Plugin System page. This page deliberately links that surface instead of repeating it."
  },
  {
    label: "WebSocket and clustering exclude each other",
    note: "cluster.enabled together with websocket.enabled is rejected at startup (the installed runtime aborts with '[Cluster] websocket.enabled is not supported with cluster.enabled'). Clustering is entered through the bundled CLI bootstrap, while createServer() always builds a single-process runtime - and this demo app boots via createServer() with websocket.enabled=true, so it is single-process by construction. Clustered WebSocket behavior is explicitly out of scope for v1."
  }
];

export function countSurface(groups: PublicApiGroup[]): Record<PublicApiEntryStatus, number> {
  const counts: Record<PublicApiEntryStatus, number> = {
    contract: 0,
    pending: 0,
    stable: 0,
    undocumented: 0
  };
  for (const group of groups) {
    for (const entry of group.entries) {
      counts[entry.status] += 1;
    }
  }
  return counts;
}
