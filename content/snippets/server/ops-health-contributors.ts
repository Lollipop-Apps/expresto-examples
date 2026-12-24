  hookManager.on(LifecycleHook.STARTUP, async context => {
    runtimeLogger = context.logger;

    context.services.addHealthContributor(PAYMENT_CONTRIBUTOR_NAME, () => {
      if (mode === "fail") {
        return {
          detail: "armed from the ops console: simulated payment provider outage",
          ok: false
        };
      }

      return { detail: "simulated probe · gateway reachable", ok: true };
    });

    context.services.addHealthContributor(
      SLOW_CONTRIBUTOR_NAME,
      async () => {
        if (mode === "hang") {
          // Never settles within the probe budget; the registry's
          // per-contributor timeout answers with the timeout as detail.
          await sleep(SLOW_PROBE_HANG_MS);

          return { detail: "never reached while armed as hang", ok: true };
        }

        return { detail: "simulated probe answered within budget", ok: true };
      },
      { timeoutMs: SLOW_CONTRIBUTOR_TIMEOUT_MS }
    );
  });
