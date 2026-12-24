import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { LifecycleHook, createServer, hookManager, type AppConfig } from "expresto-server";

import { bindCoreFeatureRuntime, registerCoreFeatureHooks } from "./lib/core-feature-demo.js";
import { bindLiveDemoRuntime, registerLiveDemoHooks } from "./lib/live-demo-runtime.js";
import { attachLiveDemoSocketBridge } from "./lib/live-demo-socket-bridge.js";
import { bindOpsConsoleDemoRuntime, registerOpsConsoleDemoHooks } from "./lib/ops-console-demo.js";
import { bindRegistryDemoRuntime, registerRegistryDemoHooks } from "./lib/registry-demo.js";
import { bindSchedulerDemoRuntime } from "./lib/scheduler-demo.js";
import { bindSecurityDemoRuntime, registerSecurityDemoHooks } from "./lib/security-demo.js";
import { attachStaticWebApp } from "./lib/static-web.js";

const currentDirectory = dirname(fileURLToPath(import.meta.url));
const currentFilePath = fileURLToPath(import.meta.url);
const repositoryRoot = resolve(currentDirectory, "../../..");
const configFilePath = resolve(repositoryRoot, "apps/server/config/middleware.config.json");
const controllersDistPath = resolve(repositoryRoot, "apps/server/dist/controllers");
const pluginsDirectoryPath = resolve(currentDirectory, "plugins");
const webDistPath = resolve(repositoryRoot, "apps/web/dist");
const jobsDirectoryPath = resolve(currentDirectory, "jobs");

function resolveSchedulerModuleExtension(): string {
  return currentFilePath.endsWith(".ts") ? ".ts" : ".js";
}

// Same path-injection rule as controllersPath and scheduler job modules: the
// resolved config snapshot is snapshotted into apps/server/.runtime/, and
// local plugin module paths resolve relative to the config file directory.
// Rewriting them to absolute paths keeps the plugin loadable from src (tsx
// dev mode) and dist (npm start) alike.
function resolvePluginModules(config: AppConfig): AppConfig["plugins"] {
  if (!config.plugins) {
    return undefined;
  }

  const moduleExtension = resolveSchedulerModuleExtension();

  return config.plugins.map(entry => ({
    ...entry,
    module: resolve(pluginsDirectoryPath, `${basename(entry.module).replace(/\.[^.]+$/, "")}${moduleExtension}`)
  }));
}

function resolveSchedulerJobs(config: AppConfig): AppConfig["scheduler"] {
  if (!config.scheduler) {
    return undefined;
  }

  const moduleExtension = resolveSchedulerModuleExtension();
  const jobs = Object.fromEntries(
    Object.entries(config.scheduler.jobs ?? {}).map(([jobName, jobConfig]) => [
      jobName,
      {
        ...jobConfig,
        module: resolve(jobsDirectoryPath, `${jobName}.job${moduleExtension}`)
      }
    ])
  );

  return {
    ...config.scheduler,
    jobs
  };
}

async function loadConfig(): Promise<AppConfig> {
  const rawConfig = await readFile(configFilePath, "utf8");
  const parsedConfig = JSON.parse(rawConfig) as AppConfig;

  return {
    ...parsedConfig,
    controllersPath: controllersDistPath,
    plugins: resolvePluginModules(parsedConfig),
    scheduler: resolveSchedulerJobs(parsedConfig)
  };
}

// createServer() only initializes the framework's config singleton when it
// receives a config file PATH (documented in its JSDoc); the ops endpoint
// GET /__config reads exactly that singleton. This app must inject absolute
// controllersPath and job module paths, so the resolved config is snapshotted
// to a gitignored runtime file and that path goes to createServer(). Without
// this, /__config answers 500 "Configuration not initialized".
async function writeResolvedConfig(config: AppConfig): Promise<string> {
  const resolvedConfigPath = resolve(repositoryRoot, "apps/server/.runtime/middleware.resolved.json");

  await mkdir(dirname(resolvedConfigPath), { recursive: true });
  await writeFile(resolvedConfigPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");

  return resolvedConfigPath;
}

async function main(): Promise<void> {
  registerCoreFeatureHooks();
  registerLiveDemoHooks();
  registerOpsConsoleDemoHooks();
  registerRegistryDemoHooks();
  registerSecurityDemoHooks();

  // The plugin context exposes services read-only (PluginServiceAccess:
  // get/has/list) so plugin rollbacks stay deterministic; a plugin therefore
  // never transitions its own service status. The registry owner - this app
  // - marks the plugin demo service 'ready' once LifecycleHook.STARTUP
  // fires, which the framework emits after all plugins loaded successfully
  // (a failed startup never reaches this hook).
  hookManager.on(LifecycleHook.STARTUP, async ctx => {
    if (ctx.services.has("pluginDemoWitness")) {
      ctx.services.setStatus("pluginDemoWitness", "ready");
    }
  });

  const config = await loadConfig();
  const resolvedConfigPath = await writeResolvedConfig(config);
  const runtime = await createServer(resolvedConfigPath);
  const host = runtime.config.host ?? "0.0.0.0";

  bindCoreFeatureRuntime(runtime.config, runtime.services, runtime.eventBus);
  bindLiveDemoRuntime(runtime.config, runtime.eventBus);
  bindOpsConsoleDemoRuntime(runtime.services);
  bindRegistryDemoRuntime(runtime.services);
  bindSchedulerDemoRuntime(runtime.config, runtime.eventBus);
  bindSecurityDemoRuntime(runtime.config, runtime.eventBus);

  attachStaticWebApp({
    app: runtime.app,
    excludedPrefixes: [config.contextRoot, config.metrics?.endpoint ?? "/__metrics", "/socket.io"],
    logger: runtime.logger.app,
    webDistPath
  });

  runtime.app.listen(config.port, host, () => {
    runtime.logger.app.info("expresto-examples runtime ready", {
      apiRoot: config.contextRoot,
      host,
      port: config.port,
      webDistPath
    });

    // Documented timing rule: runtime.getSocketServer() only returns the
    // shared Socket.IO server once runtime.app.listen(...) has succeeded.
    attachLiveDemoSocketBridge(runtime, runtime.eventBus);
  });
}

main().catch(error => {
  console.error("Failed to start expresto-examples", error);
  process.exit(1);
});
