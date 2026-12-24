import { useCallback, useEffect, useRef, useState } from "react";

import type { RuntimeDataLoadState } from "../../lib/data-state";
import {
  emitCoreFeaturePreset,
  loadCoreFeatureRuntime,
  type CoreFeatureRuntime
} from "../../lib/core-feature-runtime";

export type EventBusActions = {
  errorMessage: string;
  pendingPresetId: string | null;
  triggerPreset: (presetId: string) => void;
};

export type CoreFeatureRuntimeState = {
  errorMessage: string;
  eventActions: EventBusActions;
  loadState: RuntimeDataLoadState;
  runtime: CoreFeatureRuntime | null;
};

export function useCoreFeatureRuntime(
  token: string,
  onEventEmitted?: () => void | Promise<void>
): CoreFeatureRuntimeState {
  const [runtime, setRuntime] = useState<CoreFeatureRuntime | null>(null);
  const [loadState, setLoadState] = useState<RuntimeDataLoadState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [pendingPresetId, setPendingPresetId] = useState<string | null>(null);
  const [eventErrorMessage, setEventErrorMessage] = useState("");

  const onEventEmittedRef = useRef(onEventEmitted);

  useEffect(() => {
    onEventEmittedRef.current = onEventEmitted;
  }, [onEventEmitted]);

  useEffect(() => {
    let cancelled = false;

    async function loadFeatureRuntime() {
      setLoadState("loading");
      setErrorMessage("");

      try {
        const nextRuntime = await loadCoreFeatureRuntime();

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
          error instanceof Error ? error.message : "The runtime-backed feature data could not be loaded.";
        setRuntime(null);
        setErrorMessage(message);
        setLoadState("error");
      }
    }

    void loadFeatureRuntime();

    return () => {
      cancelled = true;
    };
  }, [token]);

  const runPreset = useCallback(
    async (presetId: string) => {
      setPendingPresetId(presetId);
      setEventErrorMessage("");

      try {
        const eventSystem = await emitCoreFeaturePreset(token, presetId);
        setRuntime(current =>
          current
            ? {
                ...current,
                eventSystem
              }
            : current
        );

        try {
          await onEventEmittedRef.current?.();
        } catch {
          // Keep the EventBus interaction responsive even if the follow-up live feed refresh fails.
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "The EventBus preset could not be emitted.";
        setEventErrorMessage(message);
      } finally {
        setPendingPresetId(null);
      }
    },
    [token]
  );

  const triggerPreset = useCallback(
    (presetId: string) => {
      void runPreset(presetId);
    },
    [runPreset]
  );

  return {
    errorMessage,
    eventActions: { errorMessage: eventErrorMessage, pendingPresetId, triggerPreset },
    loadState,
    runtime
  };
}
