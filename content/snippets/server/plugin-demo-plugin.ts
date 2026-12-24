// Excerpt of the real demo plugin (apps/server/src/plugins/plugin-demo.plugin.ts).
// The demo runtime loads this plugin through the `plugins` array in
// middleware.config.json - it is not a mock. The context members used here
// (registerService, registerController, eventBus.on, hooks.on, returned
// cleanup) are exactly the documented supported plugin surface.

const pluginDemo: ExprestoPlugin = async (ctx: ExprestoPluginContext) => {
  // 1. Service: registered through the plugin context so startup rollback can
  //    shut it down and remove it deterministically.
  ctx.registerService(SERVICE_NAME, {
    health: async () => ({
      detail: `witnessed ${getPluginDemoInternals().witness.observed} authorize decisions`,
      ok: true
    }),
    shutdown: async () => {
      ctx.logger.app.info(`plugin service '${SERVICE_NAME}' shut down`);
    }
  });

  // 2. Controller: mounted under the context root after the file-based
  //    controllers, in plugin registration order.
  ctx.registerController({
    route: "/plugins-demo",
    handlers: [
      { method: "get", path: "/", secure: false, handler: snapshotHandler },
      { method: "post", path: "/scenarios/rollback", secure: "jwt", handler: rollbackHandler },
      { method: "post", path: "/scenarios/graceful", secure: "jwt", handler: gracefulHandler }
    ]
  });

  // 3. EventBus subscription: witness every framework authorization decision
  //    and relay lab-path decisions as a plugin event the Security page
  //    renders as an extra pluginWitness stage on the closing trace.
  ctx.eventBus.on<SecurityDecisionPayload>(DECISION_EVENT, payload => {
    recordPluginDemoWitness(toWitnessEvent(payload));

    if (isLabPath(payload.path ?? "")) {
      ctx.eventBus.emit(relayEvent, { ...toWitnessEvent(payload), plugin: ctx.name });
    }
  });

  // 4. Lifecycle hooks: activation and deactivation become visible in the
  //    trace feed on the Plugin System page.
  ctx.hooks.on(LifecycleHook.INITIALIZE, async () => {
    recordPluginDemoTrace(ctx.name, "initialize", "INITIALIZE fired after plugin setup completed");
  });
  ctx.hooks.on(LifecycleHook.STARTUP, async () => {
    ctx.logger.app.info(`plugin '${ctx.name}' is active`);
  });
  ctx.hooks.on(LifecycleHook.SHUTDOWN, async () => {
    recordPluginDemoTrace(ctx.name, "shutdown", "SHUTDOWN fired: plugin is deactivating");
  });

  // 5. Cleanup: the framework only runs this on startup rollback (never on a
  //    graceful shutdown) - the rollback scenario proves the ordering.
  return async () => {
    ctx.logger.app.info(`plugin '${ctx.name}' rolled back`);
  };
};

export default pluginDemo;
