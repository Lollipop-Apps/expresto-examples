import { useOpsConsoleRuntime } from "../../hooks/useOpsConsoleRuntime";
import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource, type DataSource } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

import { OpsSurfaceSection } from "./OpsSurfaceSection";
import { RequestTraceSection } from "./RequestTraceSection";

// Metrics & Observability page (EX5): the Prometheus preview plus a full
// mini ops console. The Ops surface section drives the framework ops
// endpoints live (health readiness 503, services, routes, redacted config,
// runtime loglevel with auto-restore, parsed metrics table); the Request
// trace section demonstrates the structured logging with requestId and
// duration. All reads are the real endpoints with the workspace JWT.
export function MetricsPage({ live, runtimeSnapshot, session }: FeaturePageProps) {
  const ops = useOpsConsoleRuntime(session.token);

  if (!live.runtime) {
    return (
      <RuntimeStatePanel
        errorMessage={live.errorMessage}
        featureTitle="metrics"
        loadState={live.loadState}
      />
    );
  }

  const metrics = live.runtime.metrics;
  const source: DataSource = resolveDataSource(runtimeSnapshot);

  return (
    <div className="demo-stack">
      <StatusStrip
        cards={[
          {
            label: "Metrics endpoint",
            note: "The workspace reads a short preview directly from the running Prometheus export.",
            value: metrics.endpointPath
          },
          {
            label: "Metric names",
            note: metrics.sampleMetricNames.join(", ") || "No metrics collected yet.",
            value: metrics.sampleMetricNames.length
          },
          {
            label: "Preview status",
            note: metrics.updatedAt ?? "No metrics preview has been loaded yet.",
            value: metrics.status
          }
        ]}
        source={source}
      />

      <pre className="token-viewer">
        {metrics.sampleLines.join("\n") || "No metrics sample available yet."}
      </pre>

      <OpsSurfaceSection ops={ops} source={source} />

      <RequestTraceSection ops={ops} source={source} />
    </div>
  );
}
