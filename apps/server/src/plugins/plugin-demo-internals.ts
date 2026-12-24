// Shared module state for the plugin demo (EXPSTO-EXP).
//
// The demo plugin, the scenario runners, and the plugin's own snapshot route
// all import this module. Inside one Node process a dynamic `import()` of the
// same module URL resolves to the same ESM instance, so the rollback scenario
// runner can inspect exactly what the plugin registered while its setup ran -
// before and after the framework rolled the failed startup back. That is what
// makes "startup abort without half state" observable instead of asserted.

import type { PluginServiceAccess, StableEventBus } from "expresto-server";

export type PluginDemoTraceStage =
  | "cleanup"
  | "controller"
  | "initialize"
  | "service"
  | "service-shutdown"
  | "setup"
  | "shutdown"
  | "startup"
  | "witness";

export type PluginDemoTraceEntry = {
  detail: string;
  plugin: string;
  recordedAt: string;
  stage: PluginDemoTraceStage;
};

export type PluginDemoWitnessEvent = {
  method: string;
  observedAt: string;
  path: string;
  result: string;
  status?: number;
};

type CapturedContext = {
  eventBus: StableEventBus;
  servicesAccess: PluginServiceAccess;
};

const MAX_TRACE_ENTRIES = 40;

const trace: PluginDemoTraceEntry[] = [];

// t_a86509f2: the documented boot order (setup, registrations during setup,
// then INITIALIZE, then STARTUP) must not depend on the 40-entry trace ring
// surviving witness traffic - the same precedent as the `activated` flag
// below (EXPR N1). The first entry of each boot stage is kept in a small,
// never-truncated ledger and exposed as lifecycle.boot, so the snapshot
// proves the load order even on a server that has served hundreds of
// authorize decisions since boot.
export type PluginDemoBootStage =
  | "controller"
  | "initialize"
  | "service"
  | "setup"
  | "startup"
  | "witness";

export type PluginDemoBootLedger = {
  order: PluginDemoBootStage[];
  recordedAt: Partial<Record<PluginDemoBootStage, string>>;
};

const BOOT_STAGES = new Set<string>([
  "controller",
  "initialize",
  "service",
  "setup",
  "startup",
  "witness"
]);

const bootLedger: PluginDemoBootLedger = { order: [], recordedAt: {} };

function recordBootStage(entry: PluginDemoTraceEntry): void {
  if (!BOOT_STAGES.has(entry.stage)) {
    return;
  }

  const stage = entry.stage as PluginDemoBootStage;

  if (bootLedger.recordedAt[stage] !== undefined) {
    return; // first occurrence wins: later entries are runtime traffic
  }

  bootLedger.order.push(stage);
  bootLedger.recordedAt[stage] = entry.recordedAt;
}

// The graceful-shutdown worker runs in its own process and streams its trace
// over stdout so the scenario runner can collect it after the framework has
// exited the worker.
let echoTraceToStdout = false;

export function enablePluginDemoTraceEcho(): void {
  echoTraceToStdout = true;
}

const witness = {
  lastEvent: null as PluginDemoWitnessEvent | null,
  observed: 0
};

// EXPR N1: the lifecycle state card must not depend on the 40-entry trace
// ring buffer surviving witness traffic. The plugin sets this flag when its
// STARTUP hook fires (and clears it on SHUTDOWN); the snapshot exposes it so
// the page can show the real activation state regardless of trace churn.
let activated = false;

export function setPluginDemoActivated(active: boolean): void {
  activated = active;
}

let capturedContext: CapturedContext | null = null;

export function nowIso(): string {
  return new Date().toISOString();
}

export function recordPluginDemoTrace(
  plugin: string,
  stage: PluginDemoTraceStage,
  detail: string
): void {
  const entry: PluginDemoTraceEntry = { detail, plugin, recordedAt: nowIso(), stage };

  trace.unshift(entry);
  trace.splice(MAX_TRACE_ENTRIES);
  recordBootStage(entry);

  if (echoTraceToStdout) {
    console.log(`PLUGIN_TRACE ${JSON.stringify(entry)}`);
  }
}

export function capturePluginDemoContext(context: CapturedContext): void {
  capturedContext = context;
}

export function getPluginDemoWitness() {
  return { ...witness };
}

export function recordPluginDemoWitness(event: PluginDemoWitnessEvent): void {
  witness.observed += 1;
  witness.lastEvent = event;
}

// The live snapshot route and the scenario runner read the same state; the
// rollback scenario asserts against it after the failed createServer().
export function getPluginDemoInternals(): {
  activated: boolean;
  boot: PluginDemoBootLedger;
  captured: boolean;
  context: CapturedContext | null;
  trace: PluginDemoTraceEntry[];
  witness: { lastEvent: PluginDemoWitnessEvent | null; observed: number };
} {
  return {
    activated,
    boot: { order: [...bootLedger.order], recordedAt: { ...bootLedger.recordedAt } },
    captured: capturedContext !== null,
    context: capturedContext,
    trace: [...trace],
    witness: { ...witness }
  };
}
