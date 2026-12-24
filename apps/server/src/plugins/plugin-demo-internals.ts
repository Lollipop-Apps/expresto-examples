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
  captured: boolean;
  context: CapturedContext | null;
  trace: PluginDemoTraceEntry[];
  witness: { lastEvent: PluginDemoWitnessEvent | null; observed: number };
} {
  return {
    activated,
    captured: capturedContext !== null,
    context: capturedContext,
    trace: [...trace],
    witness: { ...witness }
  };
}
