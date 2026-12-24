import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  LifecycleHook,
  type ExprestoPlugin,
  type ExprestoPluginContext,
  type ExtRequest,
  type ExtResponse
} from "expresto-server";

import {
  capturePluginDemoContext,
  enablePluginDemoTraceEcho,
  getPluginDemoInternals,
  nowIso,
  recordPluginDemoTrace,
  recordPluginDemoWitness,
  setPluginDemoActivated,
  type PluginDemoWitnessEvent
} from "./plugin-demo-internals.js";

// Demo plugin for the Plugin System page (EXPSTO-EXP).
//
// This is a real in-process expresto-server plugin: the demo runtime loads it
// through the `plugins` array in middleware.config.json, before
// LifecycleHook.INITIALIZE runs. The plugin demonstrates the full supported
// context surface in one place:
//
//   1. registerService  -> the service shows up on the Service Registry page
//                          and in the authenticated GET /__services response.
//   2. registerController -> GET /api/plugins-demo shows up on the
//                          Controllers & Routing page and in GET /__routes
//                          with source "plugin:plugin-demo".
//   3. eventBus subscription on expresto-server.security.authorize -> every
//                          pipeline decision of the Security lab is witnessed
//                          here and relayed as a plugin event, which the
//                          Security page renders as a pluginWitness stage.
//   4. hooks.on(INITIALIZE/STARTUP/SHUTDOWN) -> the lifecycle trace on the
//                          Plugin System page shows activation and
//                          deactivation of this very plugin.
//   5. returned cleanup -> only runs on startup rollback; the rollback
//                          scenario proves it fires in reverse plugin order.

const DECISION_EVENT = "expresto-server.security.authorize";
const DEFAULT_RELAY_EVENT = "expresto-examples.plugin.authorize-witness";
const SERVICE_NAME = "pluginDemoWitness";
const SOURCE_FILE = "apps/server/src/plugins/plugin-demo.plugin.ts";

const modulePath = fileURLToPath(import.meta.url);
const pluginsDirectory = dirname(modulePath);

// Scenario runners always execute from the compiled dist tree so the child
// process is plain `node` regardless of whether this plugin was loaded from
// src (tsx dev mode) or dist (npm start).
const scenarioRunnerPath = modulePath.endsWith(".ts")
  ? resolve(pluginsDirectory, "../../dist/plugins/plugin-scenario-runner.js")
  : resolve(pluginsDirectory, "plugin-scenario-runner.js");

type SecurityDecisionPayload = {
  method?: string;
  path?: string;
  result?: string;
  status?: number;
};

type ScenarioEvidence = {
  checks: Array<{ detail: string; name: string; ok: boolean }>;
  logLines?: string[];
  ok: boolean;
  scenario: string;
  trace?: unknown[];
};

function isLabPath(path: string): boolean {
  return path.startsWith("/api/auth/") || path.startsWith("/api/demo/security/");
}

function runScenarioProcess(scenario: string): Promise<{
  evidence: ScenarioEvidence | null;
  exitCode: number | null;
  failure?: string;
  signal: NodeJS.Signals | null;
}> {
  return new Promise(resolvePromise => {
    const child = spawn(process.execPath, [scenarioRunnerPath, scenario], {
      stdio: ["ignore", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const finish = (value: {
      evidence: ScenarioEvidence | null;
      exitCode: number | null;
      failure?: string;
      signal: NodeJS.Signals | null;
    }) => {
      if (!settled) {
        settled = true;
        resolvePromise(value);
      }
    };

    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      finish({
        evidence: null,
        exitCode: null,
        failure: `scenario runner timed out after 30s (stdout tail: ${stdout.slice(-400)})`,
        signal: "SIGKILL"
      });
    }, 30000);

    child.stdout.on("data", chunk => {
      stdout += String(chunk);
    });
    child.stderr.on("data", chunk => {
      stderr += String(chunk);
    });

    child.on("error", error => {
      clearTimeout(timeout);
      finish({ evidence: null, exitCode: null, failure: String(error), signal: null });
    });

    child.on("close", (code, signal) => {
      clearTimeout(timeout);

      const resultLine = stdout
        .split("\n")
        .reverse()
        .find(line => line.startsWith("SCENARIO_RESULT "));

      if (!resultLine) {
        finish({
          evidence: null,
          exitCode: code,
          failure: `scenario runner produced no result line (exit ${code ?? signal}; stderr tail: ${stderr.slice(-400)})`,
          signal
        });
        return;
      }

      try {
        finish({ evidence: JSON.parse(resultLine.slice("SCENARIO_RESULT ".length)) as ScenarioEvidence, exitCode: code, signal });
      } catch (error) {
        finish({ evidence: null, exitCode: code, failure: `unparseable result line: ${String(error)}`, signal });
      }
    });
  });
}

const pluginDemo: ExprestoPlugin = async (ctx: ExprestoPluginContext) => {
  const options = ctx.options as { relayEvent?: string; traceToStdout?: boolean };
  const relayEvent = options.relayEvent ?? DEFAULT_RELAY_EVENT;

  if (options.traceToStdout) {
    enablePluginDemoTraceEcho();
  }

  recordPluginDemoTrace(
    ctx.name,
    "setup",
    "plugin setup ran during createServer(), before LifecycleHook.INITIALIZE"
  );
  capturePluginDemoContext({ eventBus: ctx.eventBus, servicesAccess: ctx.services });

  // 1. Service: registered through the plugin context so startup rollback can
  //    shut it down and remove it deterministically. The plugin context
  //    exposes services read-only by design (PluginServiceAccess: get/has/
  //    list), so a plugin never transitions its own service status; the demo
  //    app marks this service 'ready' through a LifecycleHook.STARTUP hook
  //    in apps/server/src/main.ts (registry-owner rule, see AP9 QA notes).
  ctx.registerService(SERVICE_NAME, {
    health: async () => ({
      detail: `witnessed ${getPluginDemoInternals().witness.observed} authorize decisions`,
      ok: true
    }),
    shutdown: async () => {
      recordPluginDemoTrace(
        ctx.name,
        "service-shutdown",
        "ServiceRegistry called shutdown() on the plugin service (deactivation path)"
      );
      ctx.logger.app.info(`plugin service '${SERVICE_NAME}' shut down`);
    }
  });
  recordPluginDemoTrace(ctx.name, "service", `registered service '${SERVICE_NAME}' via ctx.registerService`);

  // 2. Controller: mounted under the context root after the file-based
  //    controllers, in plugin registration order.
  ctx.registerController({
    route: "/plugins-demo",
    handlers: [
      {
        method: "get",
        path: "/",
        secure: false,
        handler: (_req: ExtRequest, res: ExtResponse) => {
          const internals = getPluginDemoInternals();

          res.json({
            config: {
              decisionEvent: DECISION_EVENT,
              loadOrder: "plugins load in config order, before LifecycleHook.INITIALIZE",
              name: ctx.name,
              options: ctx.options,
              relayEvent,
              route: "GET /api/plugins-demo/",
              serviceName: SERVICE_NAME,
              source: SOURCE_FILE
            },
            lifecycle: {
              activated: internals.activated,
              boot: internals.boot,
              captured: internals.captured,
              trace: internals.trace,
              witness: internals.witness
            },
            snapshotSource: SOURCE_FILE
          });
        }
      },
      {
        method: "post",
        path: "/scenarios/rollback",
        secure: "jwt",
        handler: async (_req: ExtRequest, res: ExtResponse) => {
          const outcome = await runScenarioProcess("rollback");
          res.json({
            deliveredBy: `plugin:${ctx.name} (${SOURCE_FILE})`,
            evidence: outcome.evidence,
            exitCode: outcome.exitCode,
            failure: outcome.failure ?? null,
            ok: outcome.evidence?.ok === true,
            scenario: "rollback",
            signal: outcome.signal
          });
        }
      },
      {
        method: "post",
        path: "/scenarios/graceful",
        secure: "jwt",
        handler: async (_req: ExtRequest, res: ExtResponse) => {
          const outcome = await runScenarioProcess("graceful");
          res.json({
            deliveredBy: `plugin:${ctx.name} (${SOURCE_FILE})`,
            evidence: outcome.evidence,
            exitCode: outcome.exitCode,
            failure: outcome.failure ?? null,
            ok: outcome.evidence?.ok === true,
            scenario: "graceful",
            signal: outcome.signal
          });
        }
      }
    ]
  });
  recordPluginDemoTrace(ctx.name, "controller", "mounted GET /api/plugins-demo/ via ctx.registerController");

  // 3. EventBus subscription: witness every framework authorization decision
  //    and relay it as a plugin event the Security page can render.
  ctx.eventBus.on<SecurityDecisionPayload>(DECISION_EVENT, payload => {
    const path = payload.path ?? "unknown";
    const event: PluginDemoWitnessEvent = {
      method: (payload.method ?? "UNKNOWN").toUpperCase(),
      observedAt: nowIso(),
      path,
      result: payload.result ?? "allowed",
      ...(payload.status !== undefined ? { status: payload.status } : {})
    };

    recordPluginDemoWitness(event);
    recordPluginDemoTrace(
      ctx.name,
      "witness",
      `observed ${event.result} decision for ${event.method} ${event.path}`
    );

    if (isLabPath(path)) {
      ctx.eventBus.emit(relayEvent, { ...event, plugin: ctx.name });
    }
  });
  recordPluginDemoTrace(ctx.name, "witness", `subscribed to ${DECISION_EVENT}`);

  // 4. Lifecycle hooks: activation and deactivation of this plugin become
  //    visible in the trace feed on the Plugin System page.
  ctx.hooks.on(LifecycleHook.INITIALIZE, async () => {
    recordPluginDemoTrace(ctx.name, "initialize", "LifecycleHook.INITIALIZE fired after plugin setup completed");
  });
  ctx.hooks.on(LifecycleHook.STARTUP, async () => {
    setPluginDemoActivated(true);
    recordPluginDemoTrace(ctx.name, "startup", "LifecycleHook.STARTUP fired: plugin is active");
    ctx.logger.app.info(`plugin '${ctx.name}' is active`);
  });
  ctx.hooks.on(LifecycleHook.SHUTDOWN, async () => {
    setPluginDemoActivated(false);
    recordPluginDemoTrace(ctx.name, "shutdown", "LifecycleHook.SHUTDOWN fired: plugin is deactivating");
  });

  ctx.logger.app.info(`plugin '${ctx.name}' registered service, controller, subscription, and lifecycle hooks`);

  // 5. Cleanup: the framework only runs this on startup rollback (never on a
  //    graceful shutdown) - the rollback scenario proves the ordering.
  return async () => {
    recordPluginDemoTrace(
      ctx.name,
      "cleanup",
      "returned cleanup function executed during startup rollback (reverse plugin order)"
    );
    ctx.logger.app.info(`plugin '${ctx.name}' rolled back`);
  };
};

export default pluginDemo;
