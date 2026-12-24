import { EventFeed } from "../../widgets/EventFeed";
import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

export function SchedulerPage({ live, runtimeSnapshot }: FeaturePageProps) {
  if (!live.runtime) {
    return (
      <RuntimeStatePanel
        errorMessage={live.errorMessage}
        featureTitle="scheduler"
        loadState={live.loadState}
      />
    );
  }

  const scheduler = live.runtime.scheduler;
  const source = resolveDataSource(runtimeSnapshot);

  return (
    <div className="demo-stack">
      <StatusStrip
        cards={[
          {
            label: "Demo interval",
            note: "The running scheduler job emits one visible clock-tick event every ten seconds.",
            value: scheduler.intervalLabel
          },
          {
            label: "Latest live tick",
            note: "The scheduler page now reads the current backend tick instead of a prepared preview-only value.",
            value: scheduler.latestTick
          },
          {
            label: "Recent ticks",
            note: "The backend keeps the recent clock feed available for the workspace.",
            value: scheduler.recentTicks.length
          }
        ]}
        source={source}
      />

      <EventFeed
        entries={scheduler.recentTicks.map(tick => ({
          detail: `Source: ${tick.source}`,
          key: `${tick.isoTime}-${tick.recordedAt}`,
          time: tick.recordedAt,
          title: tick.timeLabel
        }))}
        source={source}
      />
    </div>
  );
}
