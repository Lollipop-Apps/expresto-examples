// apps/server/src/lib/ops-console-demo.ts - explicit HealthContributors.
// The demo registers two named probes on the registry (ADR-013). Both show
// up in /__health dependencies with source "contributor". fail makes the
// readiness half answer 503 with the name in failedDependencies while
// liveness.alive stays true; hang never settles and is rated failed by its
// 300ms per-contributor timeout, so /__health keeps answering (ADR-017).
hookManager.on(LifecycleHook.STARTUP, async context => {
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
