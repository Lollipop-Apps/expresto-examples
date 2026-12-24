import { useCallback, useEffect, useState } from "react";

import type { RuntimeDataLoadState } from "../../lib/data-state";
import {
  loadLiveDemoRuntime,
  type LiveDemoRuntime
} from "../../lib/live-demo-runtime";

export type LiveDemoRuntimeState = {
  errorMessage: string;
  loadState: RuntimeDataLoadState;
  refreshSilently: () => Promise<void>;
  runtime: LiveDemoRuntime | null;
};

const LIVE_POLLING_INTERVAL_MS = 5000;

export function useLiveDemoRuntime(token: string): LiveDemoRuntimeState {
  const [runtime, setRuntime] = useState<LiveDemoRuntime | null>(null);
  const [loadState, setLoadState] = useState<RuntimeDataLoadState>("loading");
  const [errorMessage, setErrorMessage] = useState("");

  // Transport seam (EX2): this effect is the only place that fetches live demo
  // data. Swapping the 5s polling loop for the Socket.IO bridge happens here
  // and nowhere else; page components only consume the typed slice below.
  useEffect(() => {
    let cancelled = false;

    async function refreshLiveRuntime(isInitialLoad: boolean) {
      if (isInitialLoad) {
        setLoadState("loading");
      }

      setErrorMessage("");

      try {
        const nextRuntime = await loadLiveDemoRuntime();

        if (cancelled) {
          return;
        }

        setRuntime(nextRuntime);
        setLoadState("ready");
      } catch (error) {
        if (cancelled) {
          return;
        }

        const message =
          error instanceof Error ? error.message : "The live demo runtime data could not be loaded.";
        setRuntime(null);
        setErrorMessage(message);
        setLoadState("error");
      }
    }

    void refreshLiveRuntime(true);

    const intervalId = window.setInterval(() => {
      void refreshLiveRuntime(false);
    }, LIVE_POLLING_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [token]);

  const refreshSilently = useCallback(async () => {
    try {
      const nextRuntime = await loadLiveDemoRuntime();
      setRuntime(nextRuntime);
      setLoadState("ready");
    } catch {
      // Keep the last known live state when this follow-up refresh fails.
    }
  }, []);

  return { errorMessage, loadState, refreshSilently, runtime };
}
