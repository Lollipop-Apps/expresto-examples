import { EventFeed } from "../../widgets/EventFeed";
import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

export function LifecycleHooksPage({ core, runtimeSnapshot }: FeaturePageProps) {
  if (!core.runtime) {
    return (
      <RuntimeStatePanel
        errorMessage={core.errorMessage}
        featureTitle="lifecycle hooks"
        loadState={core.loadState}
      />
    );
  }

  const hooks = core.runtime.lifecycleHooks;
  const source = resolveDataSource(runtimeSnapshot);

  return (
    <div className="demo-stack">
      <StatusStrip
        cards={[
          {
            label: "Registered hooks",
            note: hooks.registeredHooks.join(", "),
            value: hooks.registeredHooks.length
          },
          {
            label: "Latest trace entry",
            note: hooks.entries[0]?.recordedAt ?? "No hook has been recorded yet.",
            value: hooks.entries[0]?.hook ?? "pending"
          }
        ]}
        source={source}
      />

      <EventFeed
        entries={hooks.entries.map(entry => ({
          detail: entry.detail,
          key: `${entry.hook}-${entry.recordedAt}`,
          time: entry.recordedAt,
          title: entry.hook
        }))}
        source={source}
      />
    </div>
  );
}
