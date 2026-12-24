// apps/server/src/jobs/flakyDemo.job.ts - reliability demo job.
// The UI arms the next run through the protected demo endpoint; the
// scheduler then drives timeout, retry, and exponential backoff on its own.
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
