import { useCallback, useEffect, useState } from "react";

import {
  armFlakyDemoRun,
  armSlowDemoRun,
  loadContextDemoLogLines,
  type ContextDemoLogLine,
  type FlakyArmMode
} from "../../lib/scheduler-demo-runtime";
import { isPreviewMode } from "../../lib/live-demo-runtime";

const LOG_POLL_INTERVAL_MS = 7000;

export type SchedulerDemoState = {
  actionNote: string;
  armFlaky: (mode: FlakyArmMode) => void;
  armSlow: (enabled: boolean) => void;
  logError: string;
  logLines: ContextDemoLogLine[];
  pendingAction: string | null;
};

// Owns the scheduler reliability actions (arm buttons) and the ctx.logger
// evidence (ops log tail probe). The feed itself rides inside the shared live
// runtime snapshot; this hook only adds the interactive layer.
export function useSchedulerDemoRuntime(token: string): SchedulerDemoState {
  const [actionNote, setActionNote] = useState("");
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [logLines, setLogLines] = useState<ContextDemoLogLine[]>([]);
  const [logError, setLogError] = useState("");

  const refreshLogs = useCallback(async () => {
    if (!token && !isPreviewMode()) {
      return;
    }

    try {
      const lines = await loadContextDemoLogLines(token);
      setLogLines(lines);
      setLogError("");
    } catch (error) {
      setLogError(error instanceof Error ? error.message : "The ops log tail could not be read.");
    }
  }, [token]);

  useEffect(() => {
    let cancelled = false;

    void refreshLogs();

    const intervalId = window.setInterval(() => {
      if (!cancelled) {
        void refreshLogs();
      }
    }, LOG_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [refreshLogs, token]);

  const runAction = useCallback(
    async (label: string, action: () => Promise<{ armed: boolean | FlakyArmMode; note: string }>) => {
      setPendingAction(label);
      setActionNote("");

      try {
        const result = await action();
        setActionNote(result.note);
      } catch (error) {
        setActionNote(error instanceof Error ? error.message : "The demo action failed.");
      } finally {
        setPendingAction(null);
      }
    },
    []
  );

  const armFlaky = useCallback(
    (mode: FlakyArmMode) => {
      void runAction(`arm:${mode}`, () => armFlakyDemoRun(mode, token));
    },
    [runAction, token]
  );

  const armSlow = useCallback(
    (enabled: boolean) => {
      void runAction(enabled ? "arm:slow" : "disarm:slow", () => armSlowDemoRun(enabled, token));
    },
    [runAction, token]
  );

  return { actionNote, armFlaky, armSlow, logError, logLines, pendingAction };
}
