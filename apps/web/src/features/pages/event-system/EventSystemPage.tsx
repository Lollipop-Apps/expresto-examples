import { EventFeed } from "../../widgets/EventFeed";
import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

export function EventSystemPage({ core, runtimeSnapshot }: FeaturePageProps) {
  if (!core.runtime) {
    return (
      <RuntimeStatePanel
        errorMessage={core.errorMessage}
        featureTitle="event system"
        loadState={core.loadState}
      />
    );
  }

  const eventSystem = core.runtime.eventSystem;
  const { errorMessage, pendingPresetId, triggerPreset } = core.eventActions;
  const source = resolveDataSource(runtimeSnapshot);

  return (
    <div className="demo-stack">
      <StatusStrip
        cards={[
          {
            label: "Event name",
            note: eventSystem.listenerSummary,
            value: eventSystem.eventName
          },
          {
            label: "Last preset",
            note: "The visible text field always reflects the latest emitted preset.",
            value: eventSystem.lastPresetId
          }
        ]}
        source={source}
      />

      <div className="demo-button-row">
        {eventSystem.presets.map(preset => (
          <button
            className={`secondary-button${
              eventSystem.lastPresetId === preset.id ? " secondary-button--active" : ""
            }`}
            disabled={pendingPresetId !== null}
            key={preset.id}
            onClick={() => triggerPreset(preset.id)}
            type="button"
          >
            {pendingPresetId === preset.id ? `Sending ${preset.label}...` : preset.label}
          </button>
        ))}
      </div>

      {errorMessage ? (
        <div className="inline-message inline-message--error">{errorMessage}</div>
      ) : null}

      <textarea
        className="token-viewer demo-textarea"
        readOnly
        value={eventSystem.selectedText}
      />

      <EventFeed
        emptyBody="Emit one of the presets to create the first visible EventBus entry."
        emptyTitle="No EventBus messages yet"
        entries={eventSystem.recentEvents.map(entry => ({
          detail: entry.text,
          key: `${entry.presetId}-${entry.recordedAt}`,
          time: entry.recordedAt,
          title: entry.label
        }))}
        source={source}
      />
    </div>
  );
}
