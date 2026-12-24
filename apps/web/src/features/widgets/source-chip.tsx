import type { RuntimeSnapshot } from "../../lib/runtime-snapshot";

export type DataSource = "LIVE" | "PREVIEW";

export function resolveDataSource(runtimeSnapshot: RuntimeSnapshot | null): DataSource {
  return runtimeSnapshot?.mode === "preview" ? "PREVIEW" : "LIVE";
}

export function SourceChip({ source }: { source: DataSource }) {
  return (
    <span aria-label={`Data source: ${source}`} className="source-chip widget-source">
      {source}
    </span>
  );
}

// Marks a result that was produced by a simulated server mutation in the
// offline preview (Francesco F13 degradation rule): the action visibly works
// against local mock state and is labelled, never silently faked.
export function SimulatedChip() {
  return (
    <span aria-label="Simulated server mutation" className="simulated-chip">
      Simulated
    </span>
  );
}
