import { useCallback, useEffect, useState } from "react";

import type { RuntimeDataLoadState } from "../../lib/data-state";
import {
  loadPluginSnapshot,
  runPluginScenario,
  triggerPluginLabDecision,
  type PluginScenarioKind,
  type PluginScenarioResult,
  type PluginSnapshot
} from "../../lib/plugin-demo-runtime";

const PLUGIN_POLLING_INTERVAL_MS = 4000;

export type PluginRuntimeState = {
  errorMessage: string;
  labResult: { httpStatus: number; kind: "allowed" | "denied"; ok: boolean; simulated?: boolean } | null;
  loadState: RuntimeDataLoadState;
  pendingLab: "allowed" | "denied" | null;
  pendingScenario: PluginScenarioKind | null;
  runLab: (kind: "allowed" | "denied") => void;
  runScenario: (kind: PluginScenarioKind) => void;
  runtime: PluginSnapshot | null;
  scenarioResult: PluginScenarioResult | null;
};

// Owns the Plugin System data flow: the live lifecycle snapshot from the
// plugin's own route, the lab-decision triggers the plugin witnesses on the
// decision event, and the two scenario runs (startup rollback, graceful
// shutdown). Scenario runs spawn real child processes on the server and can
// take a few seconds, so the buttons carry their own pending state.
export function usePluginRuntime(token: string): PluginRuntimeState {
  const [runtime, setRuntime] = useState<PluginSnapshot | null>(null);
  const [loadState, setLoadState] = useState<RuntimeDataLoadState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [labResult, setLabResult] = useState<PluginRuntimeState["labResult"]>(null);
  const [pendingLab, setPendingLab] = useState<"allowed" | "denied" | null>(null);
  const [scenarioResult, setScenarioResult] = useState<PluginScenarioResult | null>(null);
  const [pendingScenario, setPendingScenario] = useState<PluginScenarioKind | null>(null);

  const refresh = useCallback(async () => {
    try {
      const nextRuntime = await loadPluginSnapshot();
      setRuntime(nextRuntime);
      setLoadState("ready");
      setErrorMessage("");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The plugin snapshot could not be loaded.";
      setErrorMessage(message);
      setLoadState(current => (current === "ready" ? current : "error"));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function initialLoad() {
      setLoadState("loading");

      try {
        const nextRuntime = await loadPluginSnapshot();

        if (!cancelled) {
          setRuntime(nextRuntime);
          setLoadState("ready");
          setErrorMessage("");
        }
      } catch (error) {
        if (!cancelled) {
          const message =
            error instanceof Error ? error.message : "The plugin snapshot could not be loaded.";
          setErrorMessage(message);
          setLoadState("error");
        }
      }
    }

    void initialLoad();

    const intervalId = window.setInterval(() => {
      if (!cancelled) {
        void refresh();
      }
    }, PLUGIN_POLLING_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [refresh, token]);

  const runLab = useCallback(
    (kind: "allowed" | "denied") => {
      setPendingLab(kind);
      setLabResult(null);

      void (async () => {
        try {
          const result = await triggerPluginLabDecision(kind, token);
          setLabResult(result);
        } finally {
          setPendingLab(null);
        }

        await refresh();
        window.setTimeout(() => {
          void refresh();
        }, 600);
      })();
    },
    [refresh, token]
  );

  const runScenario = useCallback(
    (kind: PluginScenarioKind) => {
      setPendingScenario(kind);
      setScenarioResult(null);
      setErrorMessage("");

      void (async () => {
        try {
          const result = await runPluginScenario(kind, token);
          setScenarioResult(result);
        } catch (error) {
          const message =
            error instanceof Error ? error.message : `The ${kind} scenario failed to start.`;
          setErrorMessage(message);
        } finally {
          setPendingScenario(null);
        }

        void refresh();
      })();
    },
    [refresh, token]
  );

  return {
    errorMessage,
    labResult,
    loadState,
    pendingLab,
    pendingScenario,
    runLab,
    runScenario,
    runtime,
    scenarioResult
  };
}
