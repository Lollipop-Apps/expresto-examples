import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

export function MetricsPage({ live, runtimeSnapshot }: FeaturePageProps) {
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
        source={resolveDataSource(runtimeSnapshot)}
      />

      <pre className="token-viewer">
        {metrics.sampleLines.join("\n") || "No metrics sample available yet."}
      </pre>
    </div>
  );
}
