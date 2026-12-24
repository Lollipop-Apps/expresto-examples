import type { SchedulerModule } from "expresto-server";

import { consumeFlakyDemoMode, flakyDemoDelay } from "../lib/scheduler-demo.js";

// Reliability demo job (EX4). The scheduler runs this job with the
// documented reliability block from apps/server/config/middleware.config.json
//
//   "timeout": 2000,
//   "retry": 2,
//   "backoff": { "mode": "exponential", "baseMs": 1000, "maxMs": 4000 }
//
// so one run performs at most 1 + 2 attempts. The UI arms the next run
// through the protected demo endpoint:
//
// - "fail"    every attempt throws  -> job.retry with growing delayMs
//                                       (1000, 2000) then job.error with
//                                       exhausted=true, attempts=3
// - "timeout" every attempt sleeps past the 2000ms per-attempt timeout
//             -> job.timeout per attempt, retries in between, then the
//                exhausted job.error with cause="timeout"
// - "succeed" quick healthy run -> job.success (the default steady state)
const FLAKY_SLEEP_MS = 150;
const FLAKY_HANG_MS = 6000; // far beyond the configured 2000ms timeout

const flakyDemoJob: SchedulerModule = {
  id: "flakyDemo",
  async run(ctx, options) {
    const mode = consumeFlakyDemoMode();

    ctx.logger.app.info("[flakyDemo] attempt started", {
      mode,
      options: options ?? {}
    });

    if (mode === "fail") {
      throw new Error("flakyDemo armed failure: simulated dependency outage");
    }

    if (mode === "timeout") {
      // The scheduler counts the attempt as failed at 2000ms and releases
      // the reentrancy guard; this abandoned promise keeps running because
      // JavaScript cannot forcibly kill it (documented job-body hazard).
      ctx.logger.app.warn("[flakyDemo] hanging on purpose to trigger the per-attempt timeout");

      await flakyDemoDelay(FLAKY_HANG_MS);

      return;
    }

    await flakyDemoDelay(FLAKY_SLEEP_MS);
  }
};

export default flakyDemoJob;
