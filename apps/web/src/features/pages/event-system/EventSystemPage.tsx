import { EventFeed, type EventFeedEntry } from "../../widgets/EventFeed";
import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

// The bridge relays EventBus presets as `event-bus-demo · <label> · <text>`;
// splitting the summary recovers the visible parts for the per-entry chip.
function splitRelaySummary(summary: string): { label: string; text: string } {
  const parts = summary.split(" · ");

  return {
    label: parts[1] ?? "message",
    text: parts.slice(2).join(" · ")
  };
}

export function EventSystemPage({ core, live, runtimeSnapshot }: FeaturePageProps) {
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

  // Feed merge (EX2 pre-acceptance item 3): WebSocket-relayed presets lead,
  // the backend-listener snapshot fills in behind them. Both paths stamp the
  // same payload timestamp, so presetId + recordedAt deduplicates an entry
  // that arrived on both transports; the websocket copy wins the label.
  const relayedEntries: EventFeedEntry[] = (live.runtime?.transport.messages ?? [])
    .filter(message => message.kind === "event-bus-demo")
    .map(message => {
      const { label, text } = splitRelaySummary(message.summary);

      return {
        detail: text,
        key: `event-bus-demo-${message.recordedAt}`,
        time: message.recordedAt,
        title: label,
        transport: "websocket"
      };
    });
  const relayKeys = new Set(
    (live.runtime?.transport.messages ?? [])
      .filter(message => message.kind === "event-bus-demo")
      .map(message => `${message.recordedAt}`)
  );
  const backendEntries: EventFeedEntry[] = eventSystem.recentEvents
    .filter(entry => !relayKeys.has(entry.recordedAt))
    .map(entry => ({
      detail: entry.text,
      key: `${entry.presetId}-${entry.recordedAt}`,
      time: entry.recordedAt,
      title: entry.label,
      transport: "backend listener"
    }));
  const feedEntries = [...relayedEntries, ...backendEntries]
    .sort((left, right) => right.time.localeCompare(left.time))
    .slice(0, 14);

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
        entries={feedEntries}
        source={source}
      />
    </div>
  );
}
