import { isPreviewMode } from "../../../lib/preview-mode";
import { useState } from "react";

import { sendLiveDemoFlood } from "../../../lib/live-demo-socket";
import { EventFeed } from "../../widgets/EventFeed";
import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource, SimulatedChip, SourceChip } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

export function WebSocketPage({ live, runtimeSnapshot }: FeaturePageProps) {
  const [floodMessage, setFloodMessage] = useState("");
  const [floodPending, setFloodPending] = useState(false);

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
  const rateLimit = websocket.rateLimit;
  const source = resolveDataSource(runtimeSnapshot);

  const floodSize =
    (rateLimit.maxMessagesPerSocket ?? 20) + 5 > 0
      ? (rateLimit.maxMessagesPerSocket ?? 20) + 5
      : 25;

  function handleFlood() {
    setFloodPending(true);
    setFloodMessage("");

    try {
      const sent = sendLiveDemoFlood(floodSize);
      setFloodMessage(
        rateLimit.enabled === false
          ? `Sent ${sent} messages, but websocket.rateLimit is disabled in this runtime, so nothing is limited.`
          : `Sent ${sent} messages over the ${isPreviewMode() ? "preview simulation" : "open socket"} (limit ${rateLimit.maxMessagesPerSocket ?? "?"} per ${rateLimit.windowMs}ms). Watch the feed for the rate-limit event and the connection state for the "${rateLimit.action}" action.`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "The flood burst failed.";
      setFloodMessage(message);
    } finally {
      setFloodPending(false);
    }
  }

  return (
    <div className="demo-stack">
      <StatusStrip
        cards={[
          { label: "Connection state", note: websocket.note, value: websocket.status },
          {
            label: "Handshake token source",
            note: "Reported by the bridge from the last real handshake (precedence: auth.token, query.token, Authorization header).",
            value: websocket.lastTokenSource ?? "no socket connected yet"
          },
          {
            label: "Rejected handshakes",
            note: "Counted only for stage=handshake errors (missing_token / invalid_token); rate-limit events are policy events, not handshake errors.",
            value: websocket.rejectedHandshakes
          },
          {
            label: "Socket path",
            note: "The documented transport path is already visible in the workspace.",
            value: websocket.path
          }
        ]}
        source={source}
      />

      <div className="detail-grid">
        <div className="detail-card">
          <span className="detail-card__label">Rate limiting</span>
          <strong>{rateLimit.enabled ? `active · action: ${rateLimit.action}` : "disabled"}</strong>
          <p>
            websocket.rateLimit is enforced strictly after successful handshake authentication
            (ADR-015), so the limit never precedes or weakens a security decision.
          </p>
        </div>
        <div className="detail-card">
          <span className="detail-card__label">Message scope</span>
          <strong>
            {rateLimit.maxMessagesPerSocket ?? "unlimited"} messages / {rateLimit.windowMs}ms
          </strong>
          <p>
            Inbound non-reserved messages count against the fixed window; the violating message is
            never relayed and the ratelimited event is edge-triggered once per window.
          </p>
        </div>
        <div className="detail-card">
          <span className="detail-card__label">Connection scope</span>
          <strong>
            {rateLimit.maxConnectionsPerIp ?? "unlimited"} connections / client IP
          </strong>
          <p>
            {websocket.rateLimitedEvents} ratelimited event(s) observed so far; the last ones stay
            visible in the feed below.
          </p>
        </div>
        <div className="detail-card">
          <span className="detail-card__label">Disconnect recovery</span>
          <strong>one guarded auto-reconnect per disconnect</strong>
          <p>
            A rate-limit disconnect ("io server disconnect") suppresses socket.io's automatic
            reconnect. This client schedules exactly one manual reconnect {rateLimit.windowMs}ms +
            2000ms after the disconnect - the limit window resets at the disconnect, so the fresh
            handshake lands after it. If the server force-closes again without a successful
            connect in between, a loop guard keeps the socket closed and the polling feed takes
            over; the connection state text above narrates each step.
          </p>
        </div>
      </div>

      <div className="demo-button-row">
        <button
          className="secondary-button"
          disabled={floodPending}
          onClick={handleFlood}
          type="button"
        >
          {floodPending ? "Flooding..." : `Flood socket (${floodSize} messages)`}
        </button>
      </div>

      {floodMessage ? (
        <div className="inline-message">
          {isPreviewMode() ? <SimulatedChip /> : null} {floodMessage}
        </div>
      ) : null}

      <div className="detail-card">
        <span className="detail-card__label">
          Backend feed <SourceChip source={source} />
        </span>
        <strong>{transport.status}</strong>
        <p>{transport.note}</p>
      </div>

      <EventFeed
        emptyBody="Clock ticks and EventBus messages will appear here once the bridge is active."
        emptyTitle="No transport messages yet"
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
