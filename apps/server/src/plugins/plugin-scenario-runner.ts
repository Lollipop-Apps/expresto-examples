// Plugin lifecycle scenario runner (EXPSTO-EXP).
//
// Executed as a separate `node` child process by the demo plugin's
// JWT-protected scenario routes. It prints exactly one
// `SCENARIO_RESULT <json>` line on stdout; the plugin route turns that into
// the evidence envelope the Plugin System page renders.
//
//   rollback  - boots a real createServer() with [plugin-demo, broken-demo].
//               The second plugin throws; this runner then asserts the
//               documented rollback contract against the live process state:
//               reverse-order cleanup, removed services, removed EventBus
//               subscriptions, no activation, and a port that was never
//               bound. The shared internals module is the observation window:
//               the loader's dynamic import resolves to the same ESM instance
//               this process imported.
//
//   graceful  - spawns plugin-worker.js (a full runtime with the demo
//               plugin), probes the plugin route over real HTTP, then sends
//               SIGTERM and collects the streamed lifecycle trace after the
//               framework has shut the worker down. This is the live
//               register -> activate -> deactivate proof.

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createConnection } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createServer, type AppConfig } from "expresto-server";

import { getPluginDemoInternals } from "./plugin-demo-internals.js";

const ROLLBACK_PORT = 3199;
const GRACEFUL_PORT = 3198;

type Check = { detail: string; name: string; ok: boolean };

const modulePath = fileURLToPath(import.meta.url);
const pluginsDirectory = dirname(modulePath);
const repositoryRoot = resolve(pluginsDirectory, "../../../..");
const scenarioBaseDirectory = resolve(repositoryRoot, "apps/server/.runtime/plugin-scenarios");
const emptyControllersPath = resolve(scenarioBaseDirectory, "controllers");
const pluginModulePath = resolve(pluginsDirectory, "plugin-demo.plugin.js");
const brokenPluginModulePath = resolve(pluginsDirectory, "broken-demo.plugin.js");

const mode = process.argv[2];

function emitResult(result: {
  checks: Check[];
  logLines?: string[];
  port?: number;
  scenario: string;
  trace?: unknown[];
}): void {
  const ok = result.checks.every(check => check.ok);
  console.log(`SCENARIO_RESULT ${JSON.stringify({ ...result, ok })}`);
  process.exit(ok ? 0 : 1);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolveSleep => setTimeout(resolveSleep, ms));
}

// log4js file appenders flush asynchronously; give the rollback lines a short
// window to land before asserting against the log file.
async function readLogWithRetry(
  logPath: string,
  predicate: (text: string) => boolean,
  timeoutMs = 2500
): Promise<string> {
  const deadline = Date.now() + timeoutMs;

  for (;;) {
    try {
      const text = await readFile(logPath, "utf8");

      if (predicate(text) || Date.now() >= deadline) {
        return text;
      }
    } catch {
      if (Date.now() >= deadline) {
        return "";
      }
    }

    await sleep(100);
  }
}

function portRefused(port: number): Promise<boolean> {
  return new Promise(resolvePromise => {
    const socket = createConnection({ host: "127.0.0.1", port });

    socket.on("connect", () => {
      socket.destroy();
      resolvePromise(false);
    });
    socket.on("error", () => resolvePromise(true));
    socket.setTimeout(1500, () => {
      socket.destroy();
      resolvePromise(true);
    });
  });
}

function extractPluginLogLines(text: string): string[] {
  return text
    .split("\n")
    .filter(line => line.includes("plugin") || line.includes("Plugin"))
    .slice(-14);
}

async function runRollbackScenario(): Promise<void> {
  const scenarioDirectory = resolve(scenarioBaseDirectory, "rollback");
  mkdirSync(resolve(emptyControllersPath), { recursive: true });
  mkdirSync(scenarioDirectory, { recursive: true });

  const logPath = resolve(scenarioDirectory, "application.log");

  // Giovanni EXPR N2: the log4js appender appends, so a second scenario run
  // would otherwise find the PREVIOUS run's rollback lines and the log-order
  // check could pass on stale data (or read an empty file when the prior run
  // exited before flushing). Truncating before createServer() pins every
  // check to this run's evidence, so the scenario is repeatable back to back.
  writeFileSync(logPath, "", "utf8");

  const config: AppConfig = {
    contextRoot: "/api",
    controllersPath: emptyControllersPath,
    host: "127.0.0.1",
    log: {
      access: resolve(scenarioDirectory, "access.log"),
      application: logPath,
      level: "info"
    },
    port: ROLLBACK_PORT,
    plugins: [
      { enabled: true, module: pluginModulePath, name: "plugin-demo", options: { scenario: "rollback" } },
      { enabled: true, module: brokenPluginModulePath, name: "broken-demo" }
    ]
  };

  const checks: Check[] = [];
  let startupError: Error | null = null;

  try {
    await createServer(config);
  } catch (error) {
    startupError = error instanceof Error ? error : new Error(String(error));
  }

  const internals = getPluginDemoInternals();

  checks.push({
    detail: startupError
      ? `createServer() rejected startup with: ${startupError.message}`
      : "createServer() unexpectedly succeeded - the broken plugin did not abort startup",
    name: "startup-aborts-on-broken-plugin",
    ok: startupError !== null && startupError.message.includes("broken demo plugin refuses to load")
  });

  const demoTrace = internals.trace.filter(entry => entry.plugin === "plugin-demo");
  const registeredStages = new Set(demoTrace.map(entry => entry.stage));

  checks.push({
    detail: `the good plugin had registered: ${["setup", "service", "controller", "witness"].filter(stage => registeredStages.has(stage as never)).join(", ")} before the failure`,
    name: "good-plugin-was-fully-registered",
    ok: ["setup", "service", "controller", "witness"].every(stage => registeredStages.has(stage as never))
  });

  checks.push({
    detail: registeredStages.has("startup")
      ? "STARTUP fired despite the failed plugin load - startup did not abort before activation"
      : "no STARTUP trace entry exists: the INITIALIZE/STARTUP hooks never ran",
    name: "startup-never-activated-anything",
    ok: !registeredStages.has("startup")
  });

  const logText = await readLogWithRetry(
    logPath,
    text => text.includes("Rolling back plugin 'broken-demo'") && text.includes("Rolling back plugin 'plugin-demo'")
  );
  const brokenRollbackIndex = logText.indexOf("Rolling back plugin 'broken-demo'");
  const goodRollbackIndex = logText.indexOf("Rolling back plugin 'plugin-demo'");

  checks.push({
    detail:
      brokenRollbackIndex >= 0 && goodRollbackIndex >= 0
        ? `log order: broken-demo at byte ${brokenRollbackIndex}, plugin-demo at byte ${goodRollbackIndex} (reverse of load order)`
        : "both rollback log lines must exist (the framework logs one per loaded plugin during rollback)",
    name: "rollback-runs-in-reverse-plugin-order",
    ok: brokenRollbackIndex >= 0 && goodRollbackIndex >= 0 && brokenRollbackIndex < goodRollbackIndex
  });

  checks.push({
    detail: registeredStages.has("cleanup")
      ? "the cleanup function returned by the plugin setup executed"
      : "the returned cleanup function never ran",
    name: "returned-cleanup-executed",
    ok: registeredStages.has("cleanup")
  });

  const witnessServiceGone = internals.context ? !internals.context.servicesAccess.has("pluginDemoWitness") : false;
  const brokenServiceGone = internals.context ? !internals.context.servicesAccess.has("brokenDemoService") : false;

  checks.push({
    detail: `servicesAccess.has('pluginDemoWitness') = ${internals.context?.servicesAccess.has("pluginDemoWitness") ?? "no captured context"}, has('brokenDemoService') = ${internals.context?.servicesAccess.has("brokenDemoService") ?? "no captured context"}`,
    name: "plugin-services-removed-from-registry",
    ok: witnessServiceGone && brokenServiceGone
  });

  const witnessBefore = internals.witness.observed;
  internals.context?.eventBus.emit("expresto-server.security.authorize", {
    method: "GET",
    path: "/api/rollback-probe",
    result: "allowed"
  });
  const witnessAfter = getPluginDemoInternals().witness.observed;

  checks.push({
    detail: `emitting the decision event after rollback changed the witness counter from ${witnessBefore} to ${witnessAfter} (must stay equal)`,
    name: "event-subscription-removed",
    ok: witnessAfter === witnessBefore
  });

  const refused = await portRefused(ROLLBACK_PORT);

  checks.push({
    detail: refused
      ? `connecting to 127.0.0.1:${ROLLBACK_PORT} was refused - the failed runtime never bound the port`
      : `something is listening on 127.0.0.1:${ROLLBACK_PORT} despite the aborted startup`,
    name: "port-never-bound",
    ok: refused
  });

  emitResult({
    checks,
    logLines: extractPluginLogLines(logText),
    port: ROLLBACK_PORT,
    scenario: "rollback",
    trace: internals.trace.slice(0, 12)
  });
}

async function runGracefulScenario(): Promise<void> {
  const scenarioDirectory = resolve(scenarioBaseDirectory, "graceful");
  mkdirSync(resolve(emptyControllersPath), { recursive: true });
  mkdirSync(scenarioDirectory, { recursive: true });

  const workerPath = resolve(pluginsDirectory, "plugin-worker.js");
  const child = spawn(process.execPath, [workerPath], { stdio: ["ignore", "pipe", "pipe"] });

  let stdout = "";
  let stderr = "";

  // Object wrapper: the assignment happens inside the stdout data callback,
  // and TS must not narrow the property from the initial null at the check
  // sites below.
  const readyState: { payload: { probeStatus: number; serviceRegistered: boolean } | null } = {
    payload: null
  };

  let resolveExit: (value: { code: number | null; signal: NodeJS.Signals | null }) => void;
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolvePromise => {
    resolveExit = resolvePromise;
  });

  child.stdout.on("data", chunk => {
    stdout += String(chunk);

    const readyLine = stdout.split("\n").find(line => line.startsWith("PLUGIN_READY "));

    if (readyLine && readyState.payload === null) {
      try {
        readyState.payload = JSON.parse(readyLine.slice("PLUGIN_READY ".length));
      } catch {
        // ignore malformed line; the checks below report the missing ready.
      }

      // The worker has bound its port and probed the plugin route; send the
      // signal that triggers the framework's graceful shutdown path.
      child.kill("SIGTERM");
    }
  });
  child.stderr.on("data", chunk => {
    stderr += String(chunk);
  });
  child.on("close", (code, signal) => {
    resolveExit({ code, signal });
  });

  const readyTimeout = setTimeout(() => {
    child.kill("SIGKILL");
  }, 20000);
  const exitTimeout = setTimeout(() => {
    child.kill("SIGKILL");
  }, 30000);

  const readyDeadline = Date.now() + 20000;

  while (readyState.payload === null && Date.now() < readyDeadline) {
    await sleep(100);
  }

  const exitOutcome = await Promise.race([
    exited,
    sleep(30000).then(() => ({ code: null, signal: "TIMEOUT" as unknown as NodeJS.Signals }))
  ]);
  clearTimeout(readyTimeout);
  clearTimeout(exitTimeout);

  const trace = stdout
    .split("\n")
    .filter(line => line.startsWith("PLUGIN_TRACE "))
    .map(line => JSON.parse(line.slice("PLUGIN_TRACE ".length)) as {
      detail: string;
      plugin: string;
      recordedAt: string;
      stage: string;
    });
  const stages = new Set(trace.map(entry => entry.stage));
  const checks: Check[] = [];

  const ready = readyState.payload;

  checks.push({
    detail: ready
      ? `worker booted, plugin service registered: ${ready.serviceRegistered}, GET /api/plugins-demo/ answered ${ready.probeStatus}`
      : `worker never reported ready within 20s (stderr tail: ${stderr.slice(-300)})`,
    name: "plugin-registered-and-activated",
    ok: ready !== null && ready.serviceRegistered && ready.probeStatus === 200 && stages.has("startup")
  });

  checks.push({
    detail: stages.has("shutdown")
      ? "the plugin's SHUTDOWN hook fired while the framework shut the worker down"
      : "no shutdown trace entry - the plugin never deactivated",
    name: "plugin-deactivated-on-sigterm",
    ok: stages.has("shutdown")
  });

  checks.push({
    detail: stages.has("service-shutdown")
      ? "ServiceRegistry called shutdown() on the plugin service during graceful shutdown"
      : "the plugin service shutdown method was not called",
    name: "plugin-service-shutdown-called",
    ok: stages.has("service-shutdown")
  });

  checks.push({
    detail: `worker exited with code ${exitOutcome.code ?? "null"} / signal ${exitOutcome.signal ?? "none"} (cleanup must NOT run on graceful shutdown - it is the rollback path only)`,
    name: "graceful-exit-without-rollback-cleanup",
    ok: exitOutcome.code === 0 && !stages.has("cleanup")
  });

  checks.push({
    detail: (await portRefused(GRACEFUL_PORT))
      ? `the worker released 127.0.0.1:${GRACEFUL_PORT} on shutdown`
      : `port ${GRACEFUL_PORT} is still bound after shutdown`,
    name: "port-released-after-shutdown",
    ok: await portRefused(GRACEFUL_PORT)
  });

  emitResult({
    checks,
    port: GRACEFUL_PORT,
    scenario: "graceful",
    trace
  });
}

if (mode === "rollback") {
  void runRollbackScenario();
} else if (mode === "graceful") {
  void runGracefulScenario();
} else {
  console.log(`SCENARIO_RESULT ${JSON.stringify({ checks: [{ detail: `unknown scenario mode '${mode}'`, name: "mode", ok: false }], ok: false, scenario: String(mode) })}`);
  process.exit(1);
}
