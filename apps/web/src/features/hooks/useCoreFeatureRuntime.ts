import { useCallback, useEffect, useRef, useState } from "react";

import type { RuntimeDataLoadState } from "../../lib/data-state";
import {
  emitCoreFeaturePreset,
  loadCoreFeatureRuntime,
  type CoreFeatureRuntime
} from "../../lib/core-feature-runtime";
import { subscribeLiveDemoSocketMessages } from "../../lib/live-demo-socket";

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

const MAX_EVENT_ENTRIES = 6;

const EVENT_NAME = "expresto-examples.demo.event-system.message";
const EVENT_WS_SOURCE = "apps/server/src/lib/live-demo-socket-bridge.ts (websocket)";

// Merges one Socket.IO-relayed EventBus message into the visible event
// system slice. Identical records that already arrived through the polling
// snapshot (same preset and server timestamp) are never duplicated.
function applySocketEvent(
  eventSystem: CoreFeatureRuntime["eventSystem"],
  message: { label: string; presetId: string; recordedAt: string; text: string }
): CoreFeatureRuntime["eventSystem"] {
  const alreadyRecorded = eventSystem.recentEvents.some(
    entry => entry.presetId === message.presetId && entry.recordedAt === message.recordedAt
  );

  return {
    ...eventSystem,
    lastPresetId: message.presetId,
    recentEvents: alreadyRecorded
      ? eventSystem.recentEvents
      : [
          {
            eventName: EVENT_NAME,
            label: message.label,
            presetId: message.presetId,
            recordedAt: message.recordedAt,
            source: EVENT_WS_SOURCE,
            text: message.text
          },
          ...eventSystem.recentEvents
        ].slice(0, MAX_EVENT_ENTRIES),
    selectedText: message.text
  };
}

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

  // Transport seam (F10): preset messages reach this page through the one
  // shared Socket.IO connection owned by useLiveDemoRuntime. This hook only
  // subscribes to its typed messages; it never opens a socket itself.
  useEffect(() => {
    return subscribeLiveDemoSocketMessages(message => {
      if (message.kind !== "event-bus-demo") {
        return;
      }

      setRuntime(current =>
        current
          ? {
              ...current,
              eventSystem: applySocketEvent(current.eventSystem, message)
            }
          : current
      );
    });
  }, []);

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
