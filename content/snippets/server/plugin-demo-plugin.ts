// Excerpt of the real demo plugin (apps/server/src/plugins/plugin-demo.plugin.ts).
// The demo runtime loads this plugin through the `plugins` array in
// middleware.config.json - it is not a mock. Every code line below is verbatim
// from that file; omitted code is replaced by a bare `...` marker. The context
// members shown (registerService, registerController, eventBus.on, hooks.on,
// returned cleanup) are exactly the documented supported plugin surface.

const pluginDemo: ExprestoPlugin = async (ctx: ExprestoPluginContext) => {
  const options = ctx.options as { relayEvent?: string; traceToStdout?: boolean };
  const relayEvent = options.relayEvent ?? DEFAULT_RELAY_EVENT;
  ...
  // 1. Service: registered through the plugin context so startup rollback can
  //    shut it down and remove it deterministically.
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
          ...
        }
      },
      ...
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
    recordPluginDemoTrace(ctx.name, "startup", "LifecycleHook.STARTUP fired: plugin is active");
    ctx.logger.app.info(`plugin '${ctx.name}' is active`);
  });
  ctx.hooks.on(LifecycleHook.SHUTDOWN, async () => {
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
