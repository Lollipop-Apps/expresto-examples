import { useCallback, useEffect, useState } from "react";

import type { RuntimeDataLoadState } from "../../lib/data-state";
import {
  loadSecurityRuntime,
  performSecurityDemoCall,
  type SecurityDemoCallKind,
  type SecurityDemoCallResult,
  type SecurityRuntime
} from "../../lib/security-runtime";

export type SecurityRuntimeState = {
  callResult: SecurityDemoCallResult | null;
  errorMessage: string;
  loadState: RuntimeDataLoadState;
  pendingCall: SecurityDemoCallKind | null;
  runCall: (kind: SecurityDemoCallKind) => void;
  runtime: SecurityRuntime | null;
};

const SECURITY_POLLING_INTERVAL_MS = 4000;

// Owns the security lab data flow: the pipeline trace snapshot plus the four
// demo calls (permitted/forbidden resource, valid/invalid session). After a
// call the snapshot is refreshed with a short retry chain so the matching
// decision shows up next to the HTTP status without waiting for the poll.
export function useSecurityRuntime(token: string): SecurityRuntimeState {
  const [runtime, setRuntime] = useState<SecurityRuntime | null>(null);
  const [loadState, setLoadState] = useState<RuntimeDataLoadState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [callResult, setCallResult] = useState<SecurityDemoCallResult | null>(null);
  const [pendingCall, setPendingCall] = useState<SecurityDemoCallKind | null>(null);

  const refresh = useCallback(async () => {
    try {
      const nextRuntime = await loadSecurityRuntime();
      setRuntime(nextRuntime);
      setLoadState("ready");
      setErrorMessage("");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The security runtime data could not be loaded.";
      setErrorMessage(message);
      setLoadState(current => (current === "ready" ? current : "error"));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function initialLoad() {
      setLoadState("loading");

      try {
        const nextRuntime = await loadSecurityRuntime();

        if (!cancelled) {
          setRuntime(nextRuntime);
          setLoadState("ready");
          setErrorMessage("");
        }
      } catch (error) {
        if (!cancelled) {
          const message =
            error instanceof Error
              ? error.message
              : "The security runtime data could not be loaded.";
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
    }, SECURITY_POLLING_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [refresh, token]);

  const runCall = useCallback(
    (kind: SecurityDemoCallKind) => {
      setPendingCall(kind);
      setErrorMessage("");

      void (async () => {
        try {
          const result = await performSecurityDemoCall(kind, token);
          setCallResult(result);
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "The security demo call failed.";
          setErrorMessage(message);
        } finally {
          setPendingCall(null);
        }

        // The decision event lands microseconds after the response; give the
        // snapshot two short chances before falling back to the normal poll.
        await refresh();
        window.setTimeout(() => {
          void refresh();
        }, 600);
      })();
    },
    [refresh, token]
  );

  return { callResult, errorMessage, loadState, pendingCall, runCall, runtime };
}
