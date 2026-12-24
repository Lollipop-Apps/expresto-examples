import { isPreviewMode } from "./preview-mode";
import previewPluginRuntime from "../../../../content/preview/plugin-demo.json";

// Plugin System page data flow (EXPSTO-EXP).
//
// Live mode reads the snapshot route mounted by the real in-process plugin
// itself (GET /api/plugins-demo/) and triggers the two lifecycle scenarios on
// the plugin's JWT-protected routes. Preview mode keeps the same layout with
// committed mock data plus deterministic scenario twins, so the file://
// preview shows the same evidence shape as the running server.

export type PluginTraceStage =
  | "cleanup"
  | "controller"
  | "initialize"
  | "service"
  | "service-shutdown"
  | "setup"
  | "shutdown"
  | "startup"
  | "witness";

export type PluginTraceEntry = {
  detail: string;
  plugin: string;
  recordedAt: string;
  stage: PluginTraceStage;
};

export type PluginWitnessEvent = {
  method: string;
  observedAt: string;
  path: string;
  result: string;
  status?: number;
};

// Boot stages captured once each at plugin boot (first occurrence wins).
// The ledger is never truncated, unlike the trace ring, so the documented
// load order stays visible on long-running servers (t_a86509f2).
export type PluginBootStage =
  | "controller"
  | "initialize"
  | "service"
  | "setup"
  | "startup"
  | "witness";

export type PluginBootLedger = {
  order: PluginBootStage[];
  recordedAt: Partial<Record<PluginBootStage, string>>;
};

export type PluginSnapshot = {
  config: {
    decisionEvent: string;
    loadOrder: string;
    name: string;
    options: Record<string, unknown>;
    relayEvent: string;
    route: string;
    serviceName: string;
    source: string;
  };
  lifecycle: {
    activated: boolean;
    boot: PluginBootLedger;
    captured: boolean;
    trace: PluginTraceEntry[];
    witness: { lastEvent: PluginWitnessEvent | null; observed: number };
  };
  snapshotSource: string;
};

export type PluginScenarioKind = "graceful" | "rollback";

export type PluginScenarioCheck = {
  detail: string;
  name: string;
  ok: boolean;
};

export type PluginScenarioEvidence = {
  checks: PluginScenarioCheck[];
  logLines?: string[];
  ok: boolean;
  scenario: string;
  trace?: PluginTraceEntry[];
};

export type PluginScenarioResult = {
  deliveredBy: string;
  evidence: PluginScenarioEvidence | null;
  exitCode: number | null;
  failure: string | null;
  ok: boolean;
  scenario: PluginScenarioKind;
  // True only in the offline preview twin: no child process was spawned.
  simulated?: boolean;
  signal: string | null;
};

let previewState = structuredClone(previewPluginRuntime) as PluginSnapshot;

async function parseApiError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { message?: string; error?: { message?: string } };

    if (typeof data.message === "string" && data.message.length > 0) {
      return data.message;
    }

    if (typeof data.error?.message === "string" && data.error.message.length > 0) {
      return data.error.message;
    }
  } catch {
    return response.statusText || `HTTP ${response.status}`;
  }

  return response.statusText || `HTTP ${response.status}`;
}

export async function loadPluginSnapshot(): Promise<PluginSnapshot> {
  if (isPreviewMode()) {
    return structuredClone(previewState);
  }

  const response = await fetch("/api/plugins-demo/");

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  return (await response.json()) as PluginSnapshot;
}

// Triggers one real lab decision so the plugin's expresto-server.security
// .authorize subscription witnesses it and the Security page trace shows the
// pluginWitness stage next to the closing decision.
export async function triggerPluginLabDecision(
  kind: "allowed" | "denied",
  token: string
): Promise<{ httpStatus: number; kind: "allowed" | "denied"; ok: boolean; simulated?: boolean }> {
  const url =
    kind === "allowed" ? "/api/demo/security/permitted" : "/api/demo/security/forbidden";

  if (isPreviewMode()) {
    const now = new Date().toISOString();
    const path = kind === "allowed" ? "/api/demo/security/permitted" : "/api/demo/security/forbidden";

    const witnessEntry: PluginTraceEntry = {
      detail: `observed ${kind} decision for GET ${path}`,
      plugin: previewState.config.name,
      recordedAt: now,
      stage: "witness"
    };

    previewState = {
      ...previewState,
      lifecycle: {
        ...previewState.lifecycle,
        trace: [witnessEntry, ...previewState.lifecycle.trace].slice(0, 40),
        witness: {
          lastEvent: {
            method: "GET",
            observedAt: now,
            path,
            result: kind,
            ...(kind === "denied" ? { status: 403 } : {})
          },
          observed: previewState.lifecycle.witness.observed + 1
        }
      }
    };

    return { httpStatus: kind === "allowed" ? 200 : 403, kind, ok: kind === "allowed", simulated: true };
  }

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` }
  });

  return { httpStatus: response.status, kind, ok: response.ok };
}

// Deterministic preview twins of the two scenario runs. They mirror the real
// check names and evidence shape produced by
// apps/server/src/plugins/plugin-scenario-runner.ts.
function simulatePreviewScenario(scenario: PluginScenarioKind): PluginScenarioEvidence {
  if (scenario === "rollback") {
    const checks: PluginScenarioCheck[] = [
      {
        detail:
          "createServer() rejected startup with: broken demo plugin refuses to load (intentional rollback scenario failure)",
        name: "startup-aborts-on-broken-plugin",
        ok: true
      },
      {
        detail: "the good plugin had registered: setup, service, controller, witness before the failure",
        name: "good-plugin-was-fully-registered",
        ok: true
      },
      {
        detail: "no STARTUP trace entry exists: the INITIALIZE/STARTUP hooks never ran",
        name: "startup-never-activated-anything",
        ok: true
      },
      {
        detail: "log order: broken-demo rolled back before plugin-demo (reverse of load order)",
        name: "rollback-runs-in-reverse-plugin-order",
        ok: true
      },
      {
        detail: "the cleanup function returned by the plugin setup executed",
        name: "returned-cleanup-executed",
        ok: true
      },
      {
        detail: "servicesAccess.has('pluginDemoWitness') = false, has('brokenDemoService') = false",
        name: "plugin-services-removed-from-registry",
        ok: true
      },
      {
        detail: "emitting the decision event after rollback left the witness counter unchanged",
        name: "event-subscription-removed",
        ok: true
      },
      {
        detail: "connecting to 127.0.0.1:3199 was refused - the failed runtime never bound the port",
        name: "port-never-bound",
        ok: true
      }
    ];

    return {
      checks,
      logLines: [
        "Loading plugin 'plugin-demo'",
        "Plugin 'plugin-demo' loaded",
        "Loading plugin 'broken-demo'",
        "Rolling back plugin 'broken-demo'",
        "Rolling back plugin 'plugin-demo'",
        "plugin 'plugin-demo' rolled back"
      ],
      ok: true,
      scenario: "rollback"
    };
  }

  const trace: PluginTraceEntry[] = [
    {
      detail: "plugin setup ran during createServer(), before LifecycleHook.INITIALIZE",
      plugin: "plugin-demo",
      recordedAt: "2026-12-24T00:00:00.000Z",
      stage: "setup"
    },
    {
      detail: "LifecycleHook.STARTUP fired: plugin is active",
      plugin: "plugin-demo",
      recordedAt: "2026-12-24T00:00:00.100Z",
      stage: "startup"
    },
    {
      detail: "observed allowed decision for GET /api/plugins-demo/",
      plugin: "plugin-demo",
      recordedAt: "2026-12-24T00:00:00.200Z",
      stage: "witness"
    },
    {
      detail: "LifecycleHook.SHUTDOWN fired: plugin is deactivating",
      plugin: "plugin-demo",
      recordedAt: "2026-12-24T00:00:00.400Z",
      stage: "shutdown"
    },
    {
      detail: "ServiceRegistry called shutdown() on the plugin service (deactivation path)",
      plugin: "plugin-demo",
      recordedAt: "2026-12-24T00:00:00.450Z",
      stage: "service-shutdown"
    }
  ];

  return {
    checks: [
      {
        detail: "worker booted, plugin service registered: true, GET /api/plugins-demo/ answered 200",
        name: "plugin-registered-and-activated",
        ok: true
      },
      {
        detail: "the plugin's SHUTDOWN hook fired while the framework shut the worker down",
        name: "plugin-deactivated-on-sigterm",
        ok: true
      },
      {
        detail: "ServiceRegistry called shutdown() on the plugin service during graceful shutdown",
        name: "plugin-service-shutdown-called",
        ok: true
      },
      {
        detail: "worker exited with code 0 / signal none (cleanup only runs on rollback, never here)",
        name: "graceful-exit-without-rollback-cleanup",
        ok: true
      },
      {
        detail: "the worker released 127.0.0.1:3198 on shutdown",
        name: "port-released-after-shutdown",
        ok: true
      }
    ],
    ok: true,
    scenario: "graceful",
    trace
  };
}

export async function runPluginScenario(
  kind: PluginScenarioKind,
  token: string
): Promise<PluginScenarioResult> {
  if (isPreviewMode()) {
    return {
      deliveredBy: "plugin:plugin-demo (preview simulation)",
      evidence: simulatePreviewScenario(kind),
      exitCode: 0,
      failure: null,
      ok: true,
      scenario: kind,
      simulated: true,
      signal: null
    };
  }

  const response = await fetch(`/api/plugins-demo/scenarios/${kind}`, {
    headers: { Authorization: `Bearer ${token}` },
    method: "POST"
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  return (await response.json()) as PluginScenarioResult;
}
