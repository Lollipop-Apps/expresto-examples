import { createEventPayload, type SchedulerModule } from "expresto-server";

import { CONTEXT_DEMO_EVENT } from "../lib/live-demo-events.js";

// Job context demo (EX4 criterion 2): proves every HookContext facet from
// inside a scheduled run.
//
// - ctx.logger  writes a structured line into the application log; the
//               scheduler page fetches the /__logs tail (JWT-protected ops
//               endpoint) and shows the newest [contextDemo] line verbatim.
// - ctx.config  the job reads live runtime values and ships them inside the
//               emission, so the page can show what the job actually saw.
// - ctx.eventBus the emission itself crosses the EventBus to the demo lib
//               listener; "last emission received" is the visible proof.
const CONTEXT_JOB_SOURCE = "apps/server/src/jobs/contextDemo.job.ts";
const LOG_MARKER = "[contextDemo]";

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
