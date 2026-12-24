// apps/server/src/jobs/slowDemo.job.ts - reentrancy guard demo job.
// The cron fires every two seconds. When the UI arms the slow mode, the run
// takes 9s and colliding cron triggers hit the scheduler's per-job
// reentrancy guard: each collision emits
// expresto-server.scheduler.job.skipped with reason "running".
const FAST_RUN_MS = 200;
export const SLOW_RUN_MS = 9000;

const slowDemoJob: SchedulerModule = {
  id: "slowDemo",
  async run(ctx) {
    const armed = consumeSlowDemoMode();
    const durationMs = armed ? SLOW_RUN_MS : FAST_RUN_MS;

    ctx.logger.app.info("[slowDemo] run started", {
      armed,
      durationMs
    });

    await delay(durationMs);
  }
};

export default slowDemoJob;
