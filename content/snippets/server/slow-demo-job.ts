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
