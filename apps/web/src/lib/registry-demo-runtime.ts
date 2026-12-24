import previewOpsServices from "../../../../content/preview/ops-services.json";
import previewRegistryDemo from "../../../../content/preview/registry-demo.json";

import type { SchedulerReliabilityFeedEntry } from "./live-demo-runtime";
import { isPreviewMode } from "./live-demo-runtime";

// Service registry lifecycle demo client surface (EX4).
//
// - The snapshot endpoint serves the demo status machine (views, startup
//   order, healthAll, last run, status events).
// - loadOpsServices fetches GET /api/__services with the workspace JWT
//   (criterion 4: the same authenticated response the registry page renders
//   next to its UI representation). The raw JSON shown on the page is
//   stringified from this very response object, so both views are identical.

export type ServiceStatus = "failed" | "ready" | "starting" | "stopped";

export type RegistryDemoHealth = { detail?: string; ok: boolean };

export type RegistryDemoView = {
  dependsOn: string[];
  health: RegistryDemoHealth;
  name: string;
  state: { blockedBy?: string; broken: boolean; entries: number };
  status: ServiceStatus | undefined;
};

export type RegistryDemoLastRun = {
  at: string;
  blockedServices: string[];
  mode: "broken-dependency" | "healthy" | "shutdown";
  orderUsed: string[];
  // Present only in the offline preview twin: marks the run as replayed
  // against local mock state instead of the real registry.
  simulated?: boolean;
};

export type ServiceHealthReport = {
  checked: boolean;
  detail?: string;
  ok: boolean;
  status: ServiceStatus;
};

export type RegistryDemoRuntime = {
  demoNames: string[];
  healthAll: Record<string, ServiceHealthReport>;
  lastRun: RegistryDemoLastRun | null;
  source: string;
  startupOrder: string[];
  statusEvents: SchedulerReliabilityFeedEntry[];
  views: RegistryDemoView[];
};

export type OpsServiceEntry = {
  dependsOn?: string[];
  health?: ServiceHealthReport;
  kind: "lifecycle" | "plain";
  name: string;
  status?: ServiceStatus;
};

export type OpsServicesResponse = {
  services: OpsServiceEntry[];
};

async function parseApiError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { message?: string };

    if (typeof data.message === "string" && data.message.length > 0) {
      return data.message;
    }
  } catch {
    return response.statusText || `HTTP ${response.status}`;
  }

  return response.statusText || `HTTP ${response.status}`;
}

let previewState = structuredClone(previewRegistryDemo) as RegistryDemoRuntime;
let previewEventId = 1000;

function previewStatusEvent(name: string, from: string, to: string): SchedulerReliabilityFeedEntry {
  return {
    detail: `status ${from} -> ${to}`,
    event: "services.status.changed",
    id: previewEventId++,
    name,
    statusFrom: from,
    statusTo: to,
    summary: `${name} · status.changed · ${from} -> ${to}`,
    ts: new Date().toISOString()
  };
}

// Mirrors DemoLifecycleService.health() on the server
// (apps/server/src/lib/registry-demo.ts): the framework healthAll() calls
// health() on every lifecycle service, so the preview must derive ok/detail
// from the same state machine, not just copy the status (Giovanni EX4R N2:
// the healthAll table must never disagree with the status table under file://).
function previewHealthForState(state: RegistryDemoView["state"]): RegistryDemoHealth {
  if (state.broken) {
    return { detail: "armed outage: simulated dependency failure", ok: false };
  }

  if (state.blockedBy) {
    return {
      detail: `not started: dependency ${state.blockedBy} is not ready (fail-closed)`,
      ok: false
    };
  }

  return { detail: `${state.entries} entries`, ok: true };
}

function previewSetStatus(runtime: RegistryDemoRuntime, name: string, to: ServiceStatus): void {
  const view = runtime.views.find(entry => entry.name === name);

  if (!view || view.status === to) {
    return;
  }

  const from = view.status ?? "starting";

  view.status = to;
  runtime.statusEvents = [previewStatusEvent(name, from, to), ...runtime.statusEvents].slice(0, 12);

  const health = previewHealthForState(view.state);

  view.health = health;

  const report = runtime.healthAll[name];

  if (report) {
    report.status = to;
    report.ok = health.ok;
    report.checked = true;

    if (health.detail !== undefined) {
      report.detail = health.detail;
    }
  }
}

// Offline twin of the server-side fail-closed startup walk (mirrors
// apps/server/src/lib/registry-demo.ts state transitions).
function simulatePreviewStartup(breakDependency: boolean): RegistryDemoLastRun {
  const order = ["demoConfigStore", "demoCache", "demoSearchIndex"];

  for (const name of order) {
    previewSetStatus(previewState, name, "stopped");
    previewSetStatus(previewState, name, "starting");
  }

  const blockedServices: string[] = [];

  for (const name of order) {
    const view = previewState.views.find(entry => entry.name === name)!;

    view.state.broken = breakDependency && name === "demoCache";
    view.state.blockedBy = undefined;

    if (view.state.broken) {
      previewSetStatus(previewState, name, "failed");
      continue;
    }

    const failing = view.dependsOn.find(dependency => {
      const dep = previewState.views.find(entry => entry.name === dependency);

      return dep?.state.broken || dep?.state.blockedBy;
    });

    if (failing) {
      view.state.blockedBy = failing;
      blockedServices.push(name);
      previewSetStatus(previewState, name, "failed");
      continue;
    }

    view.state.entries += 1;
    previewSetStatus(previewState, name, "ready");
  }

  previewState.lastRun = {
    at: new Date().toISOString(),
    blockedServices,
    mode: breakDependency ? "broken-dependency" : "healthy",
    orderUsed: order,
    simulated: true
  };

  return previewState.lastRun;
}

function simulatePreviewShutdown(): RegistryDemoLastRun {
  const order = ["demoConfigStore", "demoCache", "demoSearchIndex"];

  for (const name of [...order].reverse()) {
    const view = previewState.views.find(entry => entry.name === name)!;

    view.state.broken = false;
    view.state.blockedBy = undefined;
    previewSetStatus(previewState, name, "stopped");
  }

  previewState.lastRun = {
    at: new Date().toISOString(),
    blockedServices: [],
    mode: "shutdown",
    orderUsed: order,
    simulated: true
  };

  return previewState.lastRun;
}

export async function loadRegistryDemoRuntime(): Promise<RegistryDemoRuntime> {
  if (isPreviewMode()) {
    return structuredClone(previewState);
  }

  const response = await fetch("/api/demo/registry");

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  return (await response.json()) as RegistryDemoRuntime;
}

export async function runRegistryStartup(breakDependency: boolean, token: string): Promise<RegistryDemoLastRun> {
  if (isPreviewMode()) {
    return simulatePreviewStartup(breakDependency);
  }

  const response = await fetch("/api/demo/registry/startup", {
    body: JSON.stringify({ break: breakDependency }),
    headers: {
      "content-type": "application/json",
      Authorization: `Bearer ${token}`
    },
    method: "POST"
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  return (await response.json()) as RegistryDemoLastRun;
}

export async function runRegistryShutdown(token: string): Promise<RegistryDemoLastRun> {
  if (isPreviewMode()) {
    return simulatePreviewShutdown();
  }

  const response = await fetch("/api/demo/registry/shutdown", {
    headers: { Authorization: `Bearer ${token}` },
    method: "POST"
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  return (await response.json()) as RegistryDemoLastRun;
}

// Authenticated /__services read (fail-closed ops policy: without the JWT
// this answers 401, which is itself part of what the page demonstrates).
export async function loadOpsServices(token: string): Promise<OpsServicesResponse> {
  if (isPreviewMode()) {
    return structuredClone(previewOpsServices) as OpsServicesResponse;
  }

  const response = await fetch("/api/__services", {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  return (await response.json()) as OpsServicesResponse;
}
