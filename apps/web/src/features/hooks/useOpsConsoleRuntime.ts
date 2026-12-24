import { useCallback, useEffect, useState } from "react";

import {
  loadApplicationLog,
  loadLogLevel,
  loadMetricsRows,
  loadOpsConfig,
  loadOpsDemoSnapshot,
  loadOpsHealth,
  loadOpsRoutes,
  loadOpsServices,
  probeRequestId,
  putLogLevel,
  setOpsReadiness,
  type OpsDemoSnapshot,
  type OpsEnvelope,
  type OpsLogLevelState,
  type OpsMetricsRow,
  type OpsReadinessMode,
  type OpsTraceMode,
  type OpsTraceProbe
} from "../../lib/ops-console-runtime";

// Owns the ops console data flow (EX5): the demo readiness toggle plus the
// untouched framework ops reads. Every ops read is kept as a full envelope
// (status + body) because the envelope is the evidence the page explains.
// The metrics table auto-refreshes on an interval; the health envelope is
// re-read after every readiness flip (with one short retry so the 503
// lands in the before/after log without waiting for the poll).

const HEALTH_POLL_INTERVAL_MS = 8000;
const METRICS_POLL_INTERVAL_MS = 5000;
const MAX_HEALTH_ENVELOPES = 3;
const MAX_TRACE_PROBES = 6;
const LOG_TAIL_LINES = 60;

export type OpsConsoleState = {
  applyLevel: (level: string) => void;
  autoRefreshMetrics: boolean;
  configEnvelope: OpsEnvelope | null;
  errorMessage: string;
  healthEnvelopes: OpsEnvelope[];
  logLines: string[];
  loglevel: OpsLogLevelState | null;
  loglevelBaseline: OpsLogLevelState | null;
  metricsError: string;
  metricsRows: OpsMetricsRow[];
  metricsUpdatedAt: string | null;
  pendingAction: string | null;
  probes: OpsTraceProbe[];
  refreshEverything: () => void;
  restoreLevel: () => void;
  routesEnvelope: OpsEnvelope | null;
  sendTrace: (mode: OpsTraceMode, customValue: string) => void;
  setAutoRefreshMetrics: (enabled: boolean) => void;
  setMode: (mode: OpsReadinessMode) => void;
  servicesEnvelope: OpsEnvelope | null;
  snapshot: OpsDemoSnapshot | null;
  unauthorizedProbe: () => void;
};

export function useOpsConsoleRuntime(token: string): OpsConsoleState {
  const [snapshot, setSnapshot] = useState<OpsDemoSnapshot | null>(null);
  const [healthEnvelopes, setHealthEnvelopes] = useState<OpsEnvelope[]>([]);
  const [servicesEnvelope, setServicesEnvelope] = useState<OpsEnvelope | null>(null);
  const [routesEnvelope, setRoutesEnvelope] = useState<OpsEnvelope | null>(null);
  const [configEnvelope, setConfigEnvelope] = useState<OpsEnvelope | null>(null);
  const [loglevel, setLoglevel] = useState<OpsLogLevelState | null>(null);
  const [loglevelBaseline, setLoglevelBaseline] = useState<OpsLogLevelState | null>(null);
  const [metricsRows, setMetricsRows] = useState<OpsMetricsRow[]>([]);
  const [metricsUpdatedAt, setMetricsUpdatedAt] = useState<string | null>(null);
  const [metricsError, setMetricsError] = useState("");
  const [autoRefreshMetrics, setAutoRefreshMetricsState] = useState(true);
  const [probes, setProbes] = useState<OpsTraceProbe[]>([]);
  const [logLines, setLogLines] = useState<string[]>([]);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const pushHealthEnvelope = useCallback((envelope: OpsEnvelope) => {
    setHealthEnvelopes(current => [envelope, ...current].slice(0, MAX_HEALTH_ENVELOPES));
  }, []);

  const refreshHealth = useCallback(
    async (label: string) => {
      pushHealthEnvelope(await loadOpsHealth(token, label));
    },
    [pushHealthEnvelope, token]
  );

  const refreshLog = useCallback(async () => {
    try {
      const lines = await loadApplicationLog(token, LOG_TAIL_LINES);
      setLogLines(lines);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "The application log tail could not be read."
      );
    }
  }, [token]);

  const refreshInventory = useCallback(async () => {
    const [services, routes, config] = await Promise.all([
      loadOpsServices(token),
      loadOpsRoutes(token),
      loadOpsConfig(token)
    ]);

    setServicesEnvelope(services);
    setRoutesEnvelope(routes);
    setConfigEnvelope(config);
  }, [token]);

  const refreshLogLevel = useCallback(async () => {
    const envelope = await loadLogLevel(token);

    if (envelope.httpStatus === 200) {
      const state = envelope.body as OpsLogLevelState;

      setLoglevel(state);
      setLoglevelBaseline(current => current ?? state);
    }
  }, [token]);

  const refreshMetrics = useCallback(async () => {
    try {
      const rows = await loadMetricsRows(token);

      setMetricsRows(rows);
      setMetricsUpdatedAt(new Date().toISOString());
      setMetricsError("");
    } catch (error) {
      setMetricsError(
        error instanceof Error ? error.message : "The metrics endpoint could not be read."
      );
    }
  }, [token]);

  useEffect(() => {
    let cancelled = false;

    void loadOpsDemoSnapshot().then(next => {
      if (!cancelled) {
        setSnapshot(next);
      }
    });
    void refreshHealth("GET /__health (page load)");
    void refreshInventory();
    void refreshLogLevel();
    void refreshMetrics();
    void refreshLog();

    return () => {
      cancelled = true;
    };
  }, [refreshHealth, refreshInventory, refreshLogLevel, refreshMetrics, refreshLog]);

  useEffect(() => {
    const healthInterval = window.setInterval(() => {
      void refreshHealth("GET /__health (poll)");
    }, HEALTH_POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(healthInterval);
    };
  }, [refreshHealth]);

  useEffect(() => {
    if (!autoRefreshMetrics) {
      return;
    }

    const metricsInterval = window.setInterval(() => {
      void refreshMetrics();
    }, METRICS_POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(metricsInterval);
    };
  }, [autoRefreshMetrics, refreshMetrics]);

  const setMode = useCallback(
    (mode: OpsReadinessMode) => {
      setPendingAction(`readiness:${mode}`);

      void (async () => {
        try {
          const next = await setOpsReadiness(token, mode);
          setSnapshot(next);
          await refreshHealth(`GET /__health (after mode=${mode})`);
          window.setTimeout(() => {
            void refreshHealth(`GET /__health (confirm mode=${mode})`);
          }, 700);
          await refreshLog();
        } catch (error) {
          setErrorMessage(
            error instanceof Error ? error.message : "The readiness toggle failed."
          );
        } finally {
          setPendingAction(null);
        }
      })();
    },
    [refreshHealth, refreshLog, token]
  );

  const unauthorizedProbe = useCallback(() => {
    setPendingAction("probe:401");

    void (async () => {
      try {
        pushHealthEnvelope(
          await loadOpsHealth(token, "GET /__health (no Authorization header)", false)
        );
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : "The unauthorized probe failed."
        );
      } finally {
        setPendingAction(null);
      }
    })();
  }, [pushHealthEnvelope, token]);

  const applyLevel = useCallback(
    (level: string) => {
      setPendingAction(`loglevel:${level}`);

      void (async () => {
        try {
          const envelope = await putLogLevel(token, level);

          if (envelope.httpStatus === 200) {
            setLoglevel(envelope.body as OpsLogLevelState);
          }

          await refreshLog();
        } catch (error) {
          setErrorMessage(
            error instanceof Error ? error.message : "The loglevel change failed."
          );
        } finally {
          setPendingAction(null);
        }
      })();
    },
    [refreshLog, token]
  );

  const restoreLevel = useCallback(() => {
    if (!loglevelBaseline) {
      return;
    }

    applyLevel(loglevelBaseline.application.toLowerCase());
  }, [applyLevel, loglevelBaseline]);

  const sendTrace = useCallback(
    (mode: OpsTraceMode, customValue: string) => {
      setPendingAction(`trace:${mode}`);

      void (async () => {
        try {
          const probe = await probeRequestId(token, mode, customValue);

          setProbes(current => [probe, ...current].slice(0, MAX_TRACE_PROBES));

          // The structured completion line lands when the response finishes,
          // so read the log tail once immediately and once after a short
          // delay to catch the line for this exact requestId.
          const collect = async () => {
            const lines = await loadApplicationLog(token, LOG_TAIL_LINES);

            setLogLines(lines);
          };

          window.setTimeout(() => {
            void collect();
          }, 400);
          window.setTimeout(() => {
            void collect();
          }, 1400);
        } catch (error) {
          setErrorMessage(
            error instanceof Error ? error.message : "The request-id probe failed."
          );
        } finally {
          setPendingAction(null);
        }
      })();
    },
    [token]
  );

  const setAutoRefreshMetrics = useCallback((enabled: boolean) => {
    setAutoRefreshMetricsState(enabled);
  }, []);

  const refreshEverything = useCallback(() => {
    void loadOpsDemoSnapshot().then(setSnapshot);
    void refreshHealth("GET /__health (manual refresh)");
    void refreshInventory();
    void refreshLogLevel();
    void refreshMetrics();
    void refreshLog();
  }, [refreshHealth, refreshInventory, refreshLogLevel, refreshMetrics, refreshLog]);

  return {
    applyLevel,
    autoRefreshMetrics,
    configEnvelope,
    errorMessage,
    healthEnvelopes,
    logLines,
    loglevel,
    loglevelBaseline,
    metricsError,
    metricsRows,
    metricsUpdatedAt,
    pendingAction,
    probes,
    refreshEverything,
    restoreLevel,
    routesEnvelope,
    sendTrace,
    setAutoRefreshMetrics,
    setMode,
    servicesEnvelope,
    snapshot,
    unauthorizedProbe
  };
}
