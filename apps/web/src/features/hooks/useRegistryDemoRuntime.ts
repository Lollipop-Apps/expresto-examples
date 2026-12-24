import { useCallback, useEffect, useState } from "react";

import type { RuntimeDataLoadState } from "../../lib/data-state";
import {
  loadOpsServices,
  loadRegistryDemoRuntime,
  runRegistryShutdown,
  runRegistryStartup,
  type OpsServicesResponse,
  type RegistryDemoLastRun,
  type RegistryDemoRuntime
} from "../../lib/registry-demo-runtime";

const REGISTRY_POLL_INTERVAL_MS = 4000;
const OPS_POLL_INTERVAL_MS = 9000;

export type RegistryDemoState = {
  errorMessage: string;
  lastActionResult: RegistryDemoLastRun | null;
  loadState: RuntimeDataLoadState;
  opsError: string;
  opsServices: OpsServicesResponse | null;
  pendingAction: string | null;
  runtime: RegistryDemoRuntime | null;
  triggerShutdown: () => void;
  triggerStartup: (breakDependency: boolean) => void;
};

// Owns the registry lifecycle data flow: the demo status machine snapshot,
// the authenticated /__services response rendered next to it, and the three
// simulation actions. After an action the snapshot is refreshed immediately
// (plus one short retry) so the status events land without poll delay.
export function useRegistryDemoRuntime(token: string): RegistryDemoState {
  const [runtime, setRuntime] = useState<RegistryDemoRuntime | null>(null);
  const [opsServices, setOpsServices] = useState<OpsServicesResponse | null>(null);
  const [opsError, setOpsError] = useState("");
  const [loadState, setLoadState] = useState<RuntimeDataLoadState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [lastActionResult, setLastActionResult] = useState<RegistryDemoLastRun | null>(null);

  const refresh = useCallback(async () => {
    try {
      const nextRuntime = await loadRegistryDemoRuntime();
      setRuntime(nextRuntime);
      setLoadState("ready");
      setErrorMessage("");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The registry demo data could not be loaded.";
      setErrorMessage(message);
      setLoadState(current => (current === "ready" ? current : "error"));
    }
  }, []);

  const refreshOps = useCallback(async () => {
    try {
      const nextOps = await loadOpsServices(token);
      setOpsServices(nextOps);
      setOpsError("");
    } catch (error) {
      setOpsError(
        error instanceof Error ? error.message : "The authenticated /__services read failed."
      );
    }
  }, [token]);

  useEffect(() => {
    let cancelled = false;

    void refresh();
    void refreshOps();

    const registryInterval = window.setInterval(() => {
      if (!cancelled) {
        void refresh();
      }
    }, REGISTRY_POLL_INTERVAL_MS);
    const opsInterval = window.setInterval(() => {
      if (!cancelled) {
        void refreshOps();
      }
    }, OPS_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(registryInterval);
      window.clearInterval(opsInterval);
    };
  }, [refresh, refreshOps, token]);

  const runAction = useCallback(
    (label: string, action: () => Promise<RegistryDemoLastRun>) => {
      setPendingAction(label);

      void (async () => {
        try {
          const result = await action();
          setLastActionResult(result);
        } catch (error) {
          setErrorMessage(
            error instanceof Error ? error.message : "The registry simulation action failed."
          );
        } finally {
          setPendingAction(null);
        }

        await refresh();
        window.setTimeout(() => {
          void refresh();
        }, 600);
      })();
    },
    [refresh]
  );

  const triggerStartup = useCallback(
    (breakDependency: boolean) => {
      runAction(breakDependency ? "startup:broken" : "startup:healthy", () =>
        runRegistryStartup(breakDependency, token)
      );
    },
    [runAction, token]
  );

  const triggerShutdown = useCallback(() => {
    runAction("shutdown", () => runRegistryShutdown(token));
  }, [runAction, token]);

  return {
    errorMessage,
    lastActionResult,
    loadState,
    opsError,
    opsServices,
    pendingAction,
    runtime,
    triggerShutdown,
    triggerStartup
  };
}
