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
