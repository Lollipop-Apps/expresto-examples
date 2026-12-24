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
  // Object bootstrap: since the F2 fix (framework 1.4.0) GET /__config reads
  // app.locals.config with the framework singleton as fallback, so passing
  // the resolved AppConfig directly is fully supported - no config-file
  // snapshot needed.
  const runtime = await createServer(config);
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
