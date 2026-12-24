// Graceful-shutdown plugin worker (EXPSTO-EXP).
//
// A complete expresto-server runtime that boots with the demo plugin, probes
// its route over real HTTP, announces readiness on stdout, and then SIGTERMs
// itself so the framework's graceful shutdown path runs: SHUTDOWN hook ->
// ServiceRegistry.shutdownAll -> clean exit. The plugin streams its lifecycle
// trace as PLUGIN_TRACE lines (options.traceToStdout), which the scenario
// runner collects after this process has exited.

import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createServer, type AppConfig } from "expresto-server";

const modulePath = fileURLToPath(import.meta.url);
const pluginsDirectory = dirname(modulePath);
const repositoryRoot = resolve(pluginsDirectory, "../../../..");
const scenarioBaseDirectory = resolve(repositoryRoot, "apps/server/.runtime/plugin-scenarios");
const emptyControllersPath = resolve(scenarioBaseDirectory, "controllers");
const workerDirectory = resolve(scenarioBaseDirectory, "graceful");

const GRACEFUL_PORT = 3198;

const config: AppConfig = {
  contextRoot: "/api",
  controllersPath: emptyControllersPath,
  host: "127.0.0.1",
  log: {
    access: resolve(workerDirectory, "access.log"),
    application: resolve(workerDirectory, "application.log"),
    level: "info"
  },
  port: GRACEFUL_PORT,
  plugins: [
    {
      enabled: true,
      module: resolve(pluginsDirectory, "plugin-demo.plugin.js"),
      name: "plugin-demo",
      options: { scenario: "graceful", traceToStdout: true }
    }
  ]
};

async function main(): Promise<void> {
  mkdirSync(emptyControllersPath, { recursive: true });
  mkdirSync(workerDirectory, { recursive: true });

  const runtime = await createServer(config);

  runtime.app.listen(GRACEFUL_PORT, config.host ?? "127.0.0.1", async () => {
    let probeStatus = 0;

    try {
      const probe = await fetch(`http://127.0.0.1:${GRACEFUL_PORT}/api/plugins-demo/`);
      probeStatus = probe.status;
    } catch {
      probeStatus = -1;
    }

    console.log(
      `PLUGIN_READY ${JSON.stringify({
        probeStatus,
        serviceRegistered: runtime.services.has("pluginDemoWitness")
      })}`
    );

    // Trigger the documented graceful shutdown (SIGTERM handler inside the
    // framework): SHUTDOWN hook, service shutdownAll, HTTP close, exit 0.
    process.kill(process.pid, "SIGTERM");
  });
}

main().catch(error => {
  console.error("plugin worker failed to boot", error);
  process.exit(1);
});
