// apps/server/src/jobs/contextDemo.job.ts - job context demo.
// One scheduled run proves every HookContext facet at once: ctx.logger
// (structured application log, visible via the /__logs ops tail), ctx.config
// (values read inside the job), ctx.eventBus (the emission itself).
const contextDemoJob: SchedulerModule = {
  id: "contextDemo",
  async run(ctx) {
    const facets = {
      contextRoot: ctx.config.contextRoot ?? "/api",
      logLevel: ctx.config.log?.level ?? "unset",
      port: ctx.config.port,
      schedulerJobs: Object.keys(ctx.config.scheduler?.jobs ?? {}).length,
      schedulerMode: ctx.config.scheduler?.mode ?? "attached"
    };

    const logMessage = `${LOG_MARKER} job context verified via ctx.logger with facets ${JSON.stringify(facets)}`;

    ctx.logger.app.info(logMessage, { source: CONTEXT_JOB_SOURCE });

    await ctx.eventBus?.emitAsync(
      CONTEXT_DEMO_EVENT,
      createEventPayload(CONTEXT_JOB_SOURCE, {
        facets,
        logMessage
      })
    );
  }
};

export default contextDemoJob;
