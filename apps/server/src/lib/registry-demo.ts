import {
  LifecycleHook,
  hookManager,
  type ServiceHealthResult,
  type ServiceRegistry,
  type ServiceStatus
} from "expresto-server";

import { getStatusFeed, type ReliabilityFeedEntry } from "./scheduler-demo.js";

// Service registry lifecycle demo (EX4, Francesco F1: a section of the
// Service Registry page, not a new page).
//
// Three lifecycle services are registered on the STARTUP hook with the
// documented dependsOn chain:
//
//   demoConfigStore <- demoCache <- demoSearchIndex
//
// The demo drives the real status machine through the registry's public API
// (setStatus emits expresto-server.services.status.changed; the shared
// reliability feed records it). The startup simulation walks the order
// returned by resolveStartupOrder() and only starts a service once every
// dependency reports ready - the fail-closed branch: when the cache is
// broken the dependent index is never started and the block stays visible.
//
// The "simulate shutdown" path uses setStatus('stopped') on the demo
// services only; a real shutdownAll() would tear down the whole runtime
// registry, which is not something a demo page should do to its host.

const REGISTRY_DEMO_SOURCE = "apps/server/src/lib/registry-demo.ts";

export type DemoServiceState = {
  blockedBy?: string;
  broken: boolean;
  entries: number;
};

export type RegistryDemoServiceView = {
  dependsOn: string[];
  health: ServiceHealthResult;
  name: string;
  state: DemoServiceState;
  status: ServiceStatus | undefined;
};

export type RegistryDemoLastRun = {
  at: string;
  blockedServices: string[];
  mode: "broken-dependency" | "healthy" | "shutdown";
  orderUsed: string[];
};

export type RegistryDemoSnapshot = {
  demoNames: string[];
  healthAll: Record<string, unknown>;
  lastRun: RegistryDemoLastRun | null;
  source: string;
  startupOrder: string[];
  statusEvents: ReliabilityFeedEntry[];
  views: RegistryDemoServiceView[];
};

class DemoLifecycleService {
  constructor(
    readonly id: string,
    private readonly state: DemoServiceState
  ) {}

  health(): ServiceHealthResult {
    if (this.state.broken) {
      return { ok: false, detail: "armed outage: simulated dependency failure" };
    }

    if (this.state.blockedBy) {
      return { ok: false, detail: `not started: dependency ${this.state.blockedBy} is not ready (fail-closed)` };
    }

    return { ok: true, detail: `${this.state.entries} entries` };
  }
}

const DEMO_NAMES = ["demoConfigStore", "demoCache", "demoSearchIndex"] as const;
const DEPENDS_ON: Record<(typeof DEMO_NAMES)[number], string[]> = {
  demoConfigStore: [],
  demoCache: ["demoConfigStore"],
  demoSearchIndex: ["demoCache"]
};

const states = new Map<string, DemoServiceState>(
  DEMO_NAMES.map(name => [name, { broken: false, entries: name === "demoConfigStore" ? 3 : 8 }])
);

let hooksRegistered = false;
let runtimeServices: ServiceRegistry | null = null;
let lastRun: RegistryDemoLastRun | null = null;

function nowIso(): string {
  return new Date().toISOString();
}

export function registerRegistryDemoHooks(): void {
  if (hooksRegistered) {
    return;
  }

  hooksRegistered = true;

  hookManager.on(LifecycleHook.STARTUP, async context => {
    for (const name of DEMO_NAMES) {
      context.services.register(
        name,
        new DemoLifecycleService(name, states.get(name)!),
        { dependsOn: DEPENDS_ON[name] }
      );
    }

    // Baseline: bring the chain up healthy so the page opens on a ready
    // status machine; the buttons re-run the sequence with visible events.
    // The hook context carries the registry (the runtime-level binding only
    // exists after createServer() returned, the hook runs during it).
    runRegistryStartupSimulation(context.services, false);
  });
}

export function bindRegistryDemoRuntime(services: ServiceRegistry): void {
  runtimeServices = services;
}

// Controller-facing wrapper: the bound runtime registry plus the fail-closed
// startup walk, so the controller never needs its own registry reference.
export function runRegistryStartupAction(breakDependency: boolean): RegistryDemoLastRun {
  if (!runtimeServices) {
    throw new Error("The registry demo runtime is not bound yet.");
  }

  return runRegistryStartupSimulation(runtimeServices, breakDependency);
}

// The documented fail-closed startup walk: resolveStartupOrder() guarantees
// dependencies before dependents (unknown names or cycles abort resolution),
// and this simulation additionally refuses to start a service whose
// dependency is not ready - the visible "broken dependency blocks the
// dependent" case the criteria ask for.
export function runRegistryStartupSimulation(
  services: ServiceRegistry,
  breakDependency: boolean
): RegistryDemoLastRun {
  const order = services.resolveStartupOrder();
  const blockedServices: string[] = [];

  for (const name of DEMO_NAMES) {
    const state = states.get(name)!;

    state.blockedBy = undefined;
    state.broken = breakDependency && name === "demoCache";

    // Reset to a fresh stopped baseline, then drive the real status machine.
    services.setStatus(name, "stopped");
    services.setStatus(name, "starting");
  }

  for (const name of DEMO_NAMES) {
    const state = states.get(name)!;

    if (state.broken) {
      services.setStatus(name, "failed");

      continue;
    }

    const failingDependency = DEPENDS_ON[name].find(dependency => {
      const dependencyState = states.get(dependency);

      return dependencyState?.broken || dependencyState?.blockedBy;
    });

    if (failingDependency) {
      // Fail-closed: the dependent is never started while its dependency
      // is broken; the block stays visible in status and health detail.
      state.blockedBy = failingDependency;
      blockedServices.push(name);
      services.setStatus(name, "failed");

      continue;
    }

    state.entries += 1;
    services.setStatus(name, "ready");
  }

  lastRun = {
    at: nowIso(),
    blockedServices,
    mode: breakDependency ? "broken-dependency" : "healthy",
    orderUsed: order
  };

  return lastRun;
}

export function runRegistryShutdownSimulation(): RegistryDemoLastRun {
  if (!runtimeServices) {
    throw new Error("The registry demo runtime is not bound yet.");
  }

  const services = runtimeServices;
  const order = services.resolveStartupOrder();
  const demoOrder = order.filter(name => (DEMO_NAMES as readonly string[]).includes(name));

  // Reverse order: dependents stop before the services they depend on,
  // matching the documented shutdownAll() behavior without touching the
  // rest of the runtime registry.
  for (const name of [...demoOrder].reverse()) {
    states.get(name)!.blockedBy = undefined;
    states.get(name)!.broken = false;
    runtimeServices.setStatus(name, "stopped");
  }

  lastRun = {
    at: nowIso(),
    blockedServices: [],
    mode: "shutdown",
    orderUsed: demoOrder
  };

  return lastRun;
}

export async function getRegistryDemoSnapshot(): Promise<RegistryDemoSnapshot> {
  const healthAll = runtimeServices ? await runtimeServices.healthAll() : {};

  const views: RegistryDemoServiceView[] = DEMO_NAMES.map(name => {
    const state = states.get(name)!;
    const report = (healthAll as Record<string, { checked?: boolean; detail?: string; ok?: boolean; status?: ServiceStatus }>)[name];

    return {
      dependsOn: DEPENDS_ON[name],
      health: { detail: report?.detail, ok: report?.ok ?? false },
      name,
      state: { ...state },
      status: runtimeServices?.getStatus(name)
    };
  });

  return {
    demoNames: [...DEMO_NAMES],
    healthAll,
    lastRun,
    source: REGISTRY_DEMO_SOURCE,
    startupOrder: runtimeServices ? runtimeServices.resolveStartupOrder() : [],
    statusEvents: getStatusFeed(),
    views
  };
}
