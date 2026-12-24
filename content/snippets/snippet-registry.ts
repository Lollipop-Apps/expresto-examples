import overviewSelectionSnippet from "./app/overview-selected-feature.tsx?raw";
import eventBusDemoSnippet from "./contracts/event-bus-demo.ts?raw";
import liveDemoMessageSnippet from "./contracts/live-demo-message.ts?raw";
import schedulerClockTickSnippet from "./contracts/scheduler-clock-tick.ts?raw";
import authControllerLoginSnippet from "./server/auth-controller-login.ts?raw";
import asyncTutorialPatternsSnippet from "./server/async-tutorial-patterns.ts?raw";
import bootstrapMainSnippet from "./server/bootstrap-main.ts?raw";
import clockDemoJobSnippet from "./server/clock-demo-job.ts?raw";
import clusteringConfigSnippet from "./contracts/clustering-config.json?raw";
import contextDemoJobSnippet from "./server/context-demo-job.ts?raw";
import coreFeatureHooksSnippet from "./server/core-feature-hooks.ts?raw";
import coreFeatureServicesSnippet from "./server/core-feature-services.ts?raw";
import demoControllerCoreFeaturesSnippet from "./server/demo-controller-core-features.ts?raw";
import eventDemoEmitterSnippet from "./server/event-demo-emitter.ts?raw";
import flakyDemoJobSnippet from "./server/flaky-demo-job.ts?raw";
import handlerStylesControllerSnippet from "./server/handler-styles-controller.ts?raw";
import jwtResponseSnippet from "./server/jwt-response.ts?raw";
import liveDemoSocketBridgeSnippet from "./server/live-demo-socket-bridge.ts?raw";
import opsHealthContributorsSnippet from "./server/ops-health-contributors.ts?raw";
import opsTraceHandlerSnippet from "./server/ops-trace-handler.ts?raw";
import pluginConfigBlockSnippet from "./server/plugin-config-block.ts?raw";
import pluginDemoPluginSnippet from "./server/plugin-demo-plugin.ts?raw";
import pluginRollbackScenarioSnippet from "./server/plugin-rollback-scenario.ts?raw";
import publicApiClockJobSnippet from "./server/clock-demo-job-full.ts?raw";
import publicApiSystemControllerSnippet from "./server/system-controller-full.ts?raw";
import registryLifecycleSnippet from "./server/registry-lifecycle.ts?raw";
import schedulerReliabilityConfigSnippet from "./server/scheduler-reliability-config.ts?raw";
import schedulerReliabilityLibSnippet from "./server/scheduler-reliability-lib.ts?raw";
import securityDecisionTraceSnippet from "./server/security-decision-trace.ts?raw";
import securityDemoRoutesSnippet from "./server/security-demo-routes.ts?raw";
import securityPipelineHooksSnippet from "./server/security-pipeline-hooks.ts?raw";
import slowDemoJobSnippet from "./server/slow-demo-job.ts?raw";
import systemHealthControllerSnippet from "./server/system-health-controller.ts?raw";
import websocketRateLimitConfigSnippet from "./server/websocket-rate-limit-config.ts?raw";
import websocketTokenSourceSnippet from "./server/websocket-token-source-detection.ts?raw";
import liveDemoSocketClientSnippet from "./web/live-demo-socket-client.ts?raw";
import loadLiveDemoRuntimeSnippet from "./web/load-live-demo-runtime.ts?raw";
import opsHealthEnvelopeClientSnippet from "./web/ops-health-envelope-client.ts?raw";
import opsServicesClientSnippet from "./web/ops-services-client.ts?raw";
import pluginScenarioClientSnippet from "./web/plugin-scenario-client.ts?raw";
import requestTraceClientSnippet from "./web/request-trace-client.ts?raw";
import verifySessionSnippet from "./web/verify-session.ts?raw";
import websocketFloodClientSnippet from "./web/websocket-flood-client.ts?raw";

export type SharedSnippetLanguage = "json" | "ts" | "tsx";
export type SharedSnippetDescriptor = {
  code: string;
  description: string;
  emphasis: "current" | "variant";
  filePath: string;
  language: SharedSnippetLanguage;
  sourceLabel: string;
  title: string;
};

const snippetRegistry = {
  "overview.protected-shell-rendering": {
    title: "Shared protected-shell rendering",
    description:
      "The authenticated app resolves the active feature and renders the shared shell around it.",
    emphasis: "current",
    filePath: "apps/web/src/app/App.tsx",
    language: "tsx",
    sourceLabel: "Current implementation",
    code: overviewSelectionSnippet.trim()
  },
  "bootstrap.server-runtime": {
    title: "Server bootstrap",
    description: "The main entry point creates the runtime and attaches the built React application.",
    emphasis: "current",
    filePath: "apps/server/src/main.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: bootstrapMainSnippet.trim()
  },
  "bootstrap.health-endpoint": {
    title: "Runtime health endpoint",
    description: "The health controller provides the bootstrap metadata used by the UI.",
    emphasis: "variant",
    filePath: "apps/server/src/controllers/system.controller.ts",
    language: "ts",
    sourceLabel: "Supporting endpoint",
    code: systemHealthControllerSnippet.trim()
  },
  "controllers.auth-controller": {
    title: "Current protected controller",
    description:
      "The auth controller already mixes route metadata with handler-level security and response shaping.",
    emphasis: "current",
    filePath: "apps/server/src/controllers/auth.controller.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: authControllerLoginSnippet.trim()
  },
  "controllers.demo-controller": {
    title: "Runtime demo controller",
    description:
      "The demo controller combines the runtime snapshot endpoints with the JWT-protected EventBus trigger.",
    emphasis: "current",
    filePath: "apps/server/src/controllers/demo.controller.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: demoControllerCoreFeaturesSnippet.trim()
  },
  "controllers.handler-styles": {
    title: "Handler authoring styles (live demo controller)",
    description:
      "One real controller answering six routes with the documented handler styles (inline arrow, named function, lambda const, class method reference) plus sync/async semantics: /await really awaits the ServiceRegistry, /reject proves the Express 5 rejection-to-500 path. Verbatim copy of the live file; each route reports the style that served it.",
    emphasis: "current",
    filePath: "apps/server/src/controllers/handler-styles.controller.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: handlerStylesControllerSnippet.trim()
  },
  "async-tutorial.patterns": {
    title: "Async pitfalls: trap vs. safe pattern",
    description:
      "Compact trap/safe pairs for the seven Stolperfallen taught on this page: forgotten await, the Express 4 rejection hang, async as decoration, uncontrolled status codes, double responses, throwing EventBus listeners, and await in loops.",
    emphasis: "variant",
    filePath: "content/snippets/server/async-tutorial-patterns.ts",
    language: "ts",
    sourceLabel: "Tutorial example",
    code: asyncTutorialPatternsSnippet.trim()
  },
  "hooks.registration": {
    title: "Lifecycle hook registration",
    description:
      "The server registers concrete initialize, startup, preInit, postInit, and security hooks and records their execution.",
    emphasis: "current",
    filePath: "apps/server/src/lib/core-feature-demo.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: coreFeatureHooksSnippet.trim()
  },
  "security.jwt-creation": {
    title: "JWT creation on the server",
    description: "The login handler signs the token and returns the session envelope to the client.",
    emphasis: "current",
    filePath: "apps/server/src/controllers/auth.controller.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: jwtResponseSnippet.trim()
  },
  "security.pipeline-hooks": {
    title: "Security hook pipeline registration",
    description:
      "All four pipeline hooks (beforeAuth, afterAuth, beforeAuthorize, afterAuthorize) run on the shared HookManager and record a per-request execution trace; the beforeAuthorize hook carries the demo deny rule.",
    emphasis: "current",
    filePath: "apps/server/src/lib/security-demo.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: securityPipelineHooksSnippet.trim()
  },
  "security.decision-trace": {
    title: "Closing the trace with the decision event",
    description:
      "The framework emits expresto-server.security.authorize once per matched request; the demo closes the traced pipeline with its allowed/denied outcome, status, and error.",
    emphasis: "current",
    filePath: "apps/server/src/lib/security-demo.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: securityDecisionTraceSnippet.trim()
  },
  "security.demo-routes": {
    title: "Permitted and forbidden demo resources",
    description:
      "Two JWT-secured demo routes with opposite beforeAuthorize outcomes: one reaches the controller, the other is denied with 403 by the hook before the controller runs.",
    emphasis: "current",
    filePath: "apps/server/src/controllers/security-demo.controller.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: securityDemoRoutesSnippet.trim()
  },
  "security.verify-session": {
    title: "JWT validation in the frontend",
    description:
      "The web client restores the stored token and validates it against the protected session endpoint.",
    emphasis: "variant",
    filePath: "apps/web/src/lib/session.ts",
    language: "ts",
    sourceLabel: "Client flow",
    code: verifySessionSnippet.trim()
  },
  "services.registry": {
    title: "ServiceRegistry demo services",
    description:
      "The startup hook registers in-memory services so the workspace can surface real registry entries.",
    emphasis: "current",
    filePath: "apps/server/src/lib/core-feature-demo.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: coreFeatureServicesSnippet.trim()
  },
  "services.lifecycle-simulation": {
    title: "Fail-closed lifecycle walk",
    description:
      "The simulation drives the real status machine via setStatus; a dependency that cannot reach ready blocks every dependent service before it is ever started.",
    emphasis: "current",
    filePath: "apps/server/src/lib/registry-demo.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: registryLifecycleSnippet.trim()
  },
  "services.ops-services-client": {
    title: "Authenticated /__services read",
    description:
      "The registry page renders its ops table and the raw response JSON from this single JWT-authorized fetch; without the token the endpoint answers 401.",
    emphasis: "current",
    filePath: "apps/web/src/lib/registry-demo-runtime.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: opsServicesClientSnippet.trim()
  },
  "event-system.emitter": {
    title: "Protected EventBus emission",
    description:
      "The Event System page triggers a JWT-protected handler that emits a typed message through the runtime EventBus.",
    emphasis: "current",
    filePath: "apps/server/src/lib/core-feature-demo.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: eventDemoEmitterSnippet.trim()
  },
  "scheduler.clock-job": {
    title: "Scheduler clock job",
    description:
      "The current scheduler job emits one typed clock-tick event every ten seconds through the shared EventBus.",
    emphasis: "current",
    filePath: "apps/server/src/jobs/clockDemo.job.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: clockDemoJobSnippet.trim()
  },
  "scheduler.reliability-config": {
    title: "Per-job reliability configuration",
    description:
      "The live middleware.config.json scheduler block: flakyDemo carries the documented per-attempt timeout, a retry budget, and exponential backoff (retry is required whenever backoff is configured).",
    emphasis: "current",
    filePath: "apps/server/config/middleware.config.json",
    language: "json",
    sourceLabel: "Live runtime configuration",
    code: schedulerReliabilityConfigSnippet.trim()
  },
  "scheduler.flaky-job": {
    title: "flakyDemo: timeout and retry under arm",
    description:
      "The UI arms the next run (fail or hang); the scheduler then produces job.retry with growing delayMs, job.timeout per attempt, and the exhausted job.error on its own.",
    emphasis: "current",
    filePath: "apps/server/src/jobs/flakyDemo.job.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: flakyDemoJobSnippet.trim()
  },
  "scheduler.slow-job": {
    title: "slowDemo: colliding triggers hit the guard",
    description:
      "Armed slow runs take 9s against a 2s cron; every colliding trigger emits job.skipped with reason running (the per-job reentrancy guard).",
    emphasis: "current",
    filePath: "apps/server/src/jobs/slowDemo.job.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: slowDemoJobSnippet.trim()
  },
  "scheduler.context-job": {
    title: "contextDemo: all three context facets",
    description:
      "One scheduled run logs via ctx.logger, reads ctx.config, and emits over ctx.eventBus; the page shows evidence for each facet separately.",
    emphasis: "current",
    filePath: "apps/server/src/jobs/contextDemo.job.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: contextDemoJobSnippet.trim()
  },
  "scheduler.reliability-lib": {
    title: "Reliability event log core",
    description:
      "The demo lib listens to every scheduler.job.* and services.status.changed event, keeps a capped feed with a dedicated status log, and relays each entry through the Socket.IO bridge.",
    emphasis: "current",
    filePath: "apps/server/src/lib/scheduler-demo.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: schedulerReliabilityLibSnippet.trim()
  },
  "live-demo.runtime-loader": {
    title: "Live demo runtime loader",
    description:
      "The web client loads the scheduler, metrics, and transport state from one shared demo endpoint.",
    emphasis: "current",
    filePath: "apps/web/src/lib/live-demo-runtime.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: loadLiveDemoRuntimeSnippet.trim()
  },
  "live-demo.socket-bridge": {
    title: "Live Socket.IO bridge",
    description:
      "The server bridge relays scheduler ticks, EventBus messages, and rate-limit events onto the shared Socket.IO server obtained from runtime.getSocketServer() after listen; handshake counting is stage-scoped and listeners detach on shutdown.",
    emphasis: "current",
    filePath: "apps/server/src/lib/live-demo-socket-bridge.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: liveDemoSocketBridgeSnippet.trim()
  },
  "live-demo.socket-client": {
    title: "Protected socket client",
    description:
      "The web client opens the JWT-protected Socket.IO session and turns every relayed message into typed live feed updates.",
    emphasis: "current",
    filePath: "apps/web/src/lib/live-demo-socket.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: liveDemoSocketClientSnippet.trim()
  },
  "websocket.rate-limit-config": {
    title: "WebSocket rate limit configuration",
    description:
      "The demo runtime configures websocket.rateLimit with a low message budget so the flood button can cross it inside one window; the limit is enforced strictly after handshake authentication (ADR-015).",
    emphasis: "current",
    filePath: "apps/server/config/middleware.config.json",
    language: "json",
    sourceLabel: "Current implementation",
    code: websocketRateLimitConfigSnippet.trim()
  },
  "websocket.token-source-detection": {
    title: "Handshake token source detection",
    description:
      "The bridge evaluates the documented precedence (auth.token, query.token, Authorization header) against each real handshake and reports which source the workspace connection used.",
    emphasis: "current",
    filePath: "apps/server/src/lib/live-demo-socket-bridge.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: websocketTokenSourceSnippet.trim()
  },
  "websocket.flood-client": {
    title: "Rate-limit flood burst",
    description:
      "Every inbound non-reserved message counts against the message scope of websocket.rateLimit, so this burst crosses maxMessagesPerSocket and triggers the ratelimited event plus the configured action.",
    emphasis: "current",
    filePath: "apps/web/src/lib/live-demo-socket.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: websocketFloodClientSnippet.trim()
  },
  "contracts.event-bus-demo": {
    title: "Planned payload shape",
    description:
      "A small typed message contract keeps the later EventBus demo predictable across live and preview mode.",
    emphasis: "variant",
    filePath: "content/snippets/contracts/event-bus-demo.ts",
    language: "ts",
    sourceLabel: "Planned variant",
    code: eventBusDemoSnippet.trim()
  },
  "contracts.scheduler-clock-tick": {
    title: "Clock-tick message contract",
    description:
      "The scheduler demo uses a small payload shape that is easy to surface in both live and preview mode.",
    emphasis: "variant",
    filePath: "content/snippets/contracts/scheduler-clock-tick.ts",
    language: "ts",
    sourceLabel: "Supporting contract",
    code: schedulerClockTickSnippet.trim()
  },
  "contracts.live-demo-message": {
    title: "Shared live message union",
    description:
      "One message contract keeps clock events and EventBus updates renderable through the same UI feed.",
    emphasis: "variant",
    filePath: "content/snippets/contracts/live-demo-message.ts",
    language: "ts",
    sourceLabel: "Supporting contract",
    code: liveDemoMessageSnippet.trim()
  },
  "metrics.health-contributors": {
    title: "Explicit HealthContributors",
    description:
      "Two named probes registered via addHealthContributor make /__health operable from the UI: fail flips readiness to 503, hang proves the per-contributor timeout (ADR-017) while liveness stays green.",
    emphasis: "current",
    filePath: "apps/server/src/lib/ops-console-demo.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: opsHealthContributorsSnippet.trim()
  },
  "metrics.trace-handler": {
    title: "Request-Trace handler with DEBUG line",
    description:
      "The JWT-protected trace route reads the framework-resolved requestId and logs one DEBUG line - the exact line the /__loglevel roundtrip makes visible in the application log.",
    emphasis: "current",
    filePath: "apps/server/src/lib/ops-console-demo.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: opsTraceHandlerSnippet.trim()
  },
  "metrics.ops-envelope-client": {
    title: "Ops reads as HTTP envelopes",
    description:
      "The cockpit returns status code plus body instead of throwing, so the readiness 503 and the fail-closed 401 (no Authorization header) are shown as first-class evidence.",
    emphasis: "current",
    filePath: "apps/web/src/lib/ops-console-runtime.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: opsHealthEnvelopeClientSnippet.trim()
  },
  "metrics.request-trace-client": {
    title: "Request-id probe client",
    description:
      "The widget sends custom, unsafe, overlong or missing x-request-id variants and reads the sanitized echo back from the response header.",
    emphasis: "current",
    filePath: "apps/web/src/lib/ops-console-runtime.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: requestTraceClientSnippet.trim()
  },
  "plugins.config-block": {
    title: "Plugin configuration in the live runtime",
    description:
      "The demo runtime's middleware.config.json plugins array: an ordered list of { name, module, enabled, options } entries; local module paths resolve from the config directory, and the loader finishes before LifecycleHook.INITIALIZE.",
    emphasis: "current",
    filePath: "apps/server/config/middleware.config.json",
    language: "json",
    sourceLabel: "Live runtime configuration",
    code: pluginConfigBlockSnippet.trim()
  },
  "plugins.demo-plugin": {
    title: "The real demo plugin",
    description:
      "Excerpt of the plugin the runtime actually loads: registerService, registerController, the expresto-server.security.authorize subscription, lifecycle hooks, and the returned rollback cleanup - the full documented plugin context surface.",
    emphasis: "current",
    filePath: "apps/server/src/plugins/plugin-demo.plugin.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: pluginDemoPluginSnippet.trim()
  },
  "plugins.rollback-scenario": {
    title: "Rollback contract assertions",
    description:
      "The scenario runner boots a real createServer() with a deliberately broken second plugin and asserts the documented rollback contract against the live process: reverse-order cleanup, removed services and subscriptions, no activation, port never bound.",
    emphasis: "current",
    filePath: "apps/server/src/plugins/plugin-scenario-runner.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: pluginRollbackScenarioSnippet.trim()
  },
  "plugins.scenario-client": {
    title: "Scenario trigger client",
    description:
      "The page buttons call the plugin's own JWT-protected scenario routes and render the child process evidence; preview mode returns a deterministic twin of the same evidence shape.",
    emphasis: "current",
    filePath: "apps/web/src/lib/plugin-demo-runtime.ts",
    language: "ts",
    sourceLabel: "Current implementation",
    code: pluginScenarioClientSnippet.trim()
  },
  "contracts.clustering-config": {
    title: "Documented cluster configuration",
    description:
      "The cluster block from the framework's clustering.md: enabled, workers, respawn, maxRestarts, workerShutdownTimeoutMs - activated through the packaged CLI bootstrap, never through createServer() itself. Kept out of this demo's runtime config on purpose (see the clustering boundary card).",
    emphasis: "variant",
    filePath: "content/snippets/contracts/clustering-config.json",
    language: "json",
    sourceLabel: "Documented variant (framework docs)",
    code: clusteringConfigSnippet.trim()
  },
  "public-api.controller-file": {
    title: "Controller authoring file (complete)",
    description:
      "The complete controller the workspace's bootstrap metadata comes from: the documented simple contract - a default export with route plus handlers[], typed through ExtRequest/ExtResponse. Verbatim copy of the live file.",
    emphasis: "current",
    filePath: "apps/server/src/controllers/system.controller.ts",
    language: "ts",
    sourceLabel: "Current implementation (full file)",
    code: publicApiSystemControllerSnippet.trim()
  },
  "public-api.job-file": {
    title: "Scheduler job authoring file (complete)",
    description:
      "The complete clockDemo job: a SchedulerModule with an id and run(ctx, options), using the full HookContext facets (ctx.logger, ctx.eventBus) plus the stable createEventPayload helper. Verbatim copy of the live file.",
    emphasis: "current",
    filePath: "apps/server/src/jobs/clockDemo.job.ts",
    language: "ts",
    sourceLabel: "Current implementation (full file)",
    code: publicApiClockJobSnippet.trim()
  }
} satisfies Record<string, SharedSnippetDescriptor>;

export type SharedSnippetId = keyof typeof snippetRegistry;

export function getSharedSnippet(snippetId: SharedSnippetId): SharedSnippetDescriptor {
  return snippetRegistry[snippetId];
}
