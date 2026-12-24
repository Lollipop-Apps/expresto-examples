import {
  LifecycleHook,
  REQUEST_ID_HEADER,
  getRequestId,
  hookManager,
  type AppLogger,
  type ExtRequest,
  type ServiceRegistry
} from "expresto-server";

// Ops console demo surface (EXPSTO-EX5, Francesco F2: a section of the
// metrics page, not a new page).
//
// Two explicit HealthContributors make the readiness half of /__health
// operable from the UI:
//
// - demoPaymentGateway: an instant probe. Armed as "fail" it reports
//   ok:false, which turns /__health into 503 with the name listed in
//   readiness.failedDependencies, while liveness.alive stays true (a
//   restart would not fix a failing payment provider, see docs/operations.md).
// - demoSlowProbe: armed as "hang" it never settles; its per-contributor
//   timeoutMs (300ms) rates it failed with the timeout as detail, so
//   /__health keeps answering instead of blocking on the probe (ADR-017).
//
// The trace handler backs the Request-Trace section: the framework's
// request-context middleware sanitizes the client x-request-id, echoes it
// as a response header, and writes one structured completion line with
// requestId + duration. This handler adds one DEBUG line of its own, which
// is what the /__loglevel roundtrip makes visible in the application log.

const OPS_CONSOLE_DEMO_SOURCE = "apps/server/src/lib/ops-console-demo.ts";

export type OpsReadinessMode = "fail" | "hang" | "healthy";

export const OPS_READINESS_MODES: readonly OpsReadinessMode[] = ["healthy", "fail", "hang"];

export const PAYMENT_CONTRIBUTOR_NAME = "demoPaymentGateway";
export const SLOW_CONTRIBUTOR_NAME = "demoSlowProbe";
export const SLOW_CONTRIBUTOR_TIMEOUT_MS = 300;
const SLOW_PROBE_HANG_MS = 1500;

export type OpsConsoleDemoSnapshot = {
  contributors: string[];
  mode: OpsReadinessMode;
  note: string;
  slowProbeTimeoutMs: number;
  source: string;
};

export type OpsTraceResponse = {
  echoHeader: string;
  handledAt: string;
  note: string;
  requestId: string | null;
  source: string;
};

let hooksRegistered = false;
let runtimeServices: ServiceRegistry | null = null;
let runtimeLogger: AppLogger | null = null;
let mode: OpsReadinessMode = "healthy";

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

export function registerOpsConsoleDemoHooks(): void {
  if (hooksRegistered) {
    return;
  }

  hooksRegistered = true;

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
}

export function bindOpsConsoleDemoRuntime(services: ServiceRegistry): void {
  runtimeServices = services;
}

export function setOpsReadinessMode(nextMode: OpsReadinessMode): OpsConsoleDemoSnapshot {
  mode = nextMode;

  return getOpsConsoleDemoSnapshot();
}

export function getOpsConsoleDemoSnapshot(): OpsConsoleDemoSnapshot {
  return {
    contributors: runtimeServices ? runtimeServices.listHealthContributors() : [],
    mode,
    note:
      "Both entries are explicit HealthContributors (addHealthContributor), visible in /__health with source: contributor. fail flips readiness to 503; hang proves the per-contributor timeout (ADR-017). Liveness never fails with them.",
    slowProbeTimeoutMs: SLOW_CONTRIBUTOR_TIMEOUT_MS,
    source: OPS_CONSOLE_DEMO_SOURCE
  };
}

// Request-Trace handler: the framework already resolved and echoed the
// sanitized x-request-id before this handler runs. The DEBUG line below is
// invisible at the configured INFO level and appears in the application log
// the moment /__loglevel switches the runtime to debug, which is exactly
// what the loglevel roundtrip demonstrates.
export function handleOpsTrace(req: ExtRequest): OpsTraceResponse {
  const requestId = getRequestId(req) ?? null;

  runtimeLogger?.app.debug("ops console trace request handled", {
    module: "ops-console-demo",
    requestId: requestId ?? undefined
  });

  return {
    echoHeader: REQUEST_ID_HEADER,
    handledAt: new Date().toISOString(),
    note: "The requestId here is the value the framework middleware resolved from the sanitized x-request-id header (or a generated UUID when the supplied value was unusable).",
    requestId,
    source: OPS_CONSOLE_DEMO_SOURCE
  };
}
