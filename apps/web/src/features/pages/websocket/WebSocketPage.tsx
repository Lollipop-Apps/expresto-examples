import { EventFeed } from "../../widgets/EventFeed";
import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

export function WebSocketPage({ live, runtimeSnapshot }: FeaturePageProps) {
  if (!live.runtime) {
    return (
      <RuntimeStatePanel
        errorMessage={live.errorMessage}
        featureTitle="websocket"
        loadState={live.loadState}
      />
    );
  }

  const websocket = live.runtime.websocket;
  const transport = live.runtime.transport;
  const source = resolveDataSource(runtimeSnapshot);

  return (
    <div className="demo-stack">
      <StatusStrip
        cards={[
          { label: "Connection state", note: websocket.note, value: websocket.status },
          {
            label: "Socket path",
            note: "The documented transport path is already visible in the workspace.",
            value: websocket.path
          },
          {
            label: "Transport auth",
            note: "The later socket bridge reuses the same JWT session that already protects the API.",
            value: websocket.authMode
          }
        ]}
        source={source}
      />

      <div className="detail-card">
        <span className="detail-card__label">Backend feed</span>
        <strong>{transport.status}</strong>
        <p>{transport.note}</p>
      </div>

      <EventFeed
        entries={transport.messages.map(message => ({
          detail: `Source: ${message.source}`,
          key: `${message.kind}-${message.recordedAt}-${message.summary}`,
          time: message.recordedAt,
          title: message.summary
        }))}
        source={source}
      />
    </div>
  );
}
