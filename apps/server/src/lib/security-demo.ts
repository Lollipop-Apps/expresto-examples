import {
  HttpError,
  LifecycleHook,
  hookManager,
  type AppConfig,
  type EventBus,
  type HookContext
} from "expresto-server";

// Security lab (EX3): live visualization of the documented security hook
// pipeline
//
//   beforeAuth -> authenticate -> afterAuth -> beforeAuthorize -> SECURITY -> afterAuthorize
//
// All four pipeline hooks are registered here and record one execution trace
// per matched lab request. The framework emits the final decision as
// `expresto-server.security.authorize`; this module closes the trace with that
// decision so the UI shows every stage plus the allowed/denied outcome.
//
// Recording is intentionally scoped to the lab routes (see isLabPath): the
// hooks fire for every matched request in the runtime, but polling endpoints
// would otherwise drown the visible trace in self-observation noise.

const SECURITY_DEMO_SOURCE = "apps/server/src/lib/security-demo.ts";

export type SecurityPipelineStage =
  | "beforeAuth"
  | "authenticate"
  | "afterAuth"
  | "beforeAuthorize"
  | "security"
  | "afterAuthorize"
  // Observer stage (EXPSTO-EXP): not part of the framework pipeline itself,
  // but the visible reaction of the demo plugin's EventBus subscription to
  // the closing expresto-server.security.authorize decision event.
  | "pluginWitness";

export type SecurityTraceStageEntry = {
  detail: string;
  recordedAt: string;
  stage: SecurityPipelineStage;
};

export type SecurityTraceEntry = {
  error?: string;
  finishedAt: string | null;
  id: number;
  method: string;
  mode: string;
  path: string;
  result: "allowed" | "denied" | "in-progress";
  stages: SecurityTraceStageEntry[];
  startedAt: string;
  status?: number;
};

export type SecurityDemoRuntimeResponse = {
  config: {
    authorizeDenyPath: string;
    basicEnabled: boolean;
    decisionEvent: string;
    jwtEnabled: boolean;
    pipelineStages: SecurityPipelineStage[];
    recordingScope: string[];
    source: string;
  };
  counters: { allowed: number; denied: number; tracedRequests: number };
  recentTraces: SecurityTraceEntry[];
};

type RequestLike = {
  auth?: Record<string, unknown>;
  headers?: Record<string, unknown>;
  method?: string;
  originalUrl?: string;
  routeMeta?: { controller?: string; fullPath?: string; mode?: string };
  url?: string;
  user?: Record<string, unknown>;
};

type SecurityAuthorizeEventPayload = {
  controller?: string;
  error?: string;
  method?: string;
  mode?: string;
  path?: string;
  result?: string;
  route?: string;
  status?: number;
  ts?: string;
};

const PIPELINE_STAGES: SecurityPipelineStage[] = [
  "beforeAuth",
  "authenticate",
  "afterAuth",
  "beforeAuthorize",
  "security",
  "afterAuthorize",
  "pluginWitness"
];

const DECISION_EVENT = "expresto-server.security.authorize";
// Emitted by the demo plugin (apps/server/src/plugins/plugin-demo.plugin.ts)
// for every lab-path decision it witnesses on the decision event.
const PLUGIN_WITNESS_EVENT = "expresto-examples.plugin.authorize-witness";
const FORBIDDEN_DEMO_PATH = "/api/demo/security/forbidden";
const FORBIDDEN_DENY_MESSAGE = "security demo policy denies this resource";
const MAX_TRACED_REQUESTS = 8;

let hooksRegistered = false;
let eventBusBound = false;
let runtimeConfig: AppConfig | null = null;
let nextTraceId = 1;
let counters = { allowed: 0, denied: 0, tracedRequests: 0 };

const traces: SecurityTraceEntry[] = [];
const tracesByRequest = new WeakMap<object, SecurityTraceEntry>();
// Open traces waiting for their decision event, keyed by "METHOD path".
const openTraces = new Map<string, SecurityTraceEntry[]>();

function nowIso(): string {
  return new Date().toISOString();
}

function requestPath(request: RequestLike): string {
  return request.originalUrl ?? request.url ?? "unknown route";
}

function requestKey(request: RequestLike): string {
  return `${(request.method ?? "UNKNOWN").toUpperCase()} ${requestPath(request)}`;
}

// Only the lab routes are recorded; every other matched request still runs
// the full pipeline, it is just not surfaced in this trace.
function isLabPath(path: string): boolean {
  return path.startsWith("/api/auth/") || path.startsWith("/api/demo/security/");
}

function ensureTrace(request: RequestLike): SecurityTraceEntry | null {
  const path = requestPath(request);

  if (!isLabPath(path)) {
    return null;
  }

  const existing = tracesByRequest.get(request);

  if (existing) {
    return existing;
  }

  const trace: SecurityTraceEntry = {
    finishedAt: null,
    id: nextTraceId++,
    method: (request.method ?? "UNKNOWN").toUpperCase(),
    mode: request.routeMeta?.mode ?? "unknown",
    path,
    result: "in-progress",
    stages: [],
    startedAt: nowIso()
  };

  traces.unshift(trace);
  traces.splice(MAX_TRACED_REQUESTS);
  tracesByRequest.set(request, trace);

  const key = requestKey(request);
  const queue = openTraces.get(key) ?? [];
  queue.push(trace);
  openTraces.set(key, queue);
  counters.tracedRequests += 1;

  return trace;
}

function recordStage(
  request: RequestLike,
  stage: SecurityPipelineStage,
  detail: string
): void {
  const trace = ensureTrace(request);

  if (!trace) {
    return;
  }

  trace.stages.push({ detail, recordedAt: nowIso(), stage });
}

function closeTrace(
  trace: SecurityTraceEntry,
  result: "allowed" | "denied",
  status: number | undefined,
  error: string | undefined
): void {
  trace.result = result;
  // The decision event carries a status only for denials; an allowed
  // pipeline that reached the controller answers 200 by contract.
  trace.status = status ?? (result === "allowed" ? 200 : undefined);
  trace.error = error;
  trace.finishedAt = nowIso();

  if (result === "allowed") {
    counters.allowed += 1;
  } else {
    counters.denied += 1;
  }

  const key = `${trace.method} ${trace.path}`;
  const queue = openTraces.get(key);

  if (queue) {
    const index = queue.indexOf(trace);

    if (index >= 0) {
      queue.splice(index, 1);
    }
  }
}

function describeUser(request: RequestLike): string {
  const user = request.user ?? request.auth;

  if (!user) {
    return "no identity attached yet";
  }

  const username = typeof user.username === "string" ? user.username : "unknown subject";
  const role = typeof user.role === "string" ? ` role=${user.role}` : "";

  return `identity ${username}${role}`;
}

function takesForbiddenDemoRoute(path: string): boolean {
  return path === FORBIDDEN_DEMO_PATH;
}

export function registerSecurityDemoHooks(): void {
  if (hooksRegistered) {
    return;
  }

  hooksRegistered = true;

  // beforeAuth: secured routes only, before credential validation.
  hookManager.on(LifecycleHook.BEFORE_AUTH, async (ctx: HookContext) => {
    const request = ctx.request as unknown as RequestLike | undefined;

    if (request) {
      recordStage(request, "beforeAuth", "secured route, credentials not validated yet");
    }
  });

  // afterAuth: secured routes only, req.auth is set. The framework-internal
  // authenticate stage ran between beforeAuth and here, so it is synthesized.
  hookManager.on(LifecycleHook.AFTER_AUTH, async (ctx: HookContext) => {
    const request = ctx.request as unknown as RequestLike | undefined;

    if (!request) {
      return;
    }

    recordStage(request, "authenticate", "framework credential check passed");
    recordStage(request, "afterAuth", describeUser(request));
  });

  // beforeAuthorize: every matched route, including public ones. This is the
  // resource-level authorization point and where the demo deny rule lives.
  hookManager.on(LifecycleHook.BEFORE_AUTHORIZE, async (ctx: HookContext) => {
    const request = ctx.request as unknown as RequestLike | undefined;

    if (!request) {
      return;
    }

    const path = requestPath(request);

    if (takesForbiddenDemoRoute(path)) {
      recordStage(request, "beforeAuthorize", "resource policy: deny (throwing HttpError 403)");
      // Blocking semantics per lifecycle docs: a thrown HttpError becomes
      // the response status, the request never reaches the controller, and
      // the decision event reports result=denied with this status/error.
      throw new HttpError(403, FORBIDDEN_DENY_MESSAGE);
    }

    recordStage(request, "beforeAuthorize", "resource policy: allow");
  });

  // afterAuthorize: observer stage right before the controller handler.
  hookManager.on(LifecycleHook.AFTER_AUTHORIZE, async (ctx: HookContext) => {
    const request = ctx.request as unknown as RequestLike | undefined;

    if (request) {
      recordStage(request, "afterAuthorize", "pipeline passed, handing over to the controller");
    }
  });
}

export function bindSecurityDemoRuntime(config: AppConfig, eventBus: EventBus): void {
  runtimeConfig = config;

  if (eventBusBound) {
    return;
  }

  eventBusBound = true;

  // Plugin witness (EXPSTO-EXP): the demo plugin subscribed to the decision
  // event during createServer() and relays every lab-path decision as a
  // plugin event. Because its subscription predates this module's binding,
  // the relay lands while the traced pipeline is still open, so the witness
  // shows up as an extra stage on the very trace the decision closes.
  eventBus.on<{
    method?: string;
    path?: string;
    plugin?: string;
    result?: string;
  }>(PLUGIN_WITNESS_EVENT, payload => {
    const path = payload.path ?? "";

    if (!isLabPath(path)) {
      return;
    }

    const key = `${(payload.method ?? "UNKNOWN").toUpperCase()} ${path}`;
    const trace = openTraces.get(key)?.[0];

    if (trace) {
      trace.stages.push({
        detail: `plugin '${payload.plugin ?? "plugin-demo"}' observed the ${payload.result ?? "allowed"} decision on ${DECISION_EVENT}`,
        recordedAt: nowIso(),
        stage: "pluginWitness"
      });
    }
  });

  // The framework emits this event once per matched request as the final
  // authorization decision of the pipeline (see event-catalog.md).
  eventBus.on<SecurityAuthorizeEventPayload>(DECISION_EVENT, payload => {
    const path = payload.path ?? "";

    if (!isLabPath(path)) {
      return;
    }

    const key = `${(payload.method ?? "UNKNOWN").toUpperCase()} ${path}`;
    const queue = openTraces.get(key);
    const trace = queue?.shift();
    const result = payload.result === "denied" ? "denied" : "allowed";

    if (!trace) {
      // Decision without a recorded stage (for example a public lab route
      // whose stages were not traced): keep the decision visible standalone.
      const standalone: SecurityTraceEntry = {
        finishedAt: nowIso(),
        id: nextTraceId++,
        method: (payload.method ?? "UNKNOWN").toUpperCase(),
        mode: payload.mode ?? "unknown",
        path,
        result,
        stages: [],
        startedAt: payload.ts ?? nowIso(),
        status: payload.status
      };
      standalone.error = payload.error;
      traces.unshift(standalone);
      traces.splice(MAX_TRACED_REQUESTS);

      if (result === "allowed") {
        counters.allowed += 1;
      } else {
        counters.denied += 1;
      }

      return;
    }

    // Authentication failed between beforeAuth and afterAuth: make the
    // internal authenticate stage failure visible in the trace.
    if (
      result === "denied" &&
      trace.stages.some(entry => entry.stage === "beforeAuth") &&
      !trace.stages.some(entry => entry.stage === "afterAuth") &&
      !trace.stages.some(entry => entry.stage === "authenticate")
    ) {
      trace.stages.push({
        detail: `framework credential check failed: ${payload.error ?? "authentication rejected"}`,
        recordedAt: payload.ts ?? nowIso(),
        stage: "authenticate"
      });
    }

    closeTrace(trace, result, payload.status, payload.error);
  });
}

export function getSecurityDemoRuntime(): SecurityDemoRuntimeResponse {
  return {
    config: {
      authorizeDenyPath: FORBIDDEN_DEMO_PATH,
      basicEnabled: Boolean(runtimeConfig?.auth?.basic?.enabled),
      decisionEvent: DECISION_EVENT,
      jwtEnabled: Boolean(runtimeConfig?.auth?.jwt?.enabled),
      pipelineStages: [...PIPELINE_STAGES],
      recordingScope: ["/api/auth/*", "/api/demo/security/* (except the snapshot route)"],
      source: SECURITY_DEMO_SOURCE
    },
    counters: { ...counters },
    recentTraces: traces.map(trace => ({
      ...trace,
      stages: [...trace.stages]
    }))
  };
}
