import type { SchedulerModule } from "expresto-server";

import { consumeSlowDemoMode } from "../lib/scheduler-demo.js";

// Reentrancy demo job (EX4). The cron fires every two seconds, so the only
// way a run can still be executing when the next trigger lands is a slow
// body. The UI arms exactly that: the next run takes SLOW_RUN_MS, every cron
// trigger that collides with it hits the scheduler's per-job reentrancy
// guard and produces expresto-server.scheduler.job.skipped with
// reason="running" (the framework has no manual trigger API; a colliding
// cron trigger is the documented path to the guard).
const FAST_RUN_MS = 200;
export const SLOW_RUN_MS = 9000;

function delay(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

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
