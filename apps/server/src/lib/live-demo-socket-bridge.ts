import {
  type EventBus,
  type ExprestoRuntime,
  createEventPayload,
  type StandardEventPayload
} from "expresto-server";

import {
  EVENT_SYSTEM_DEMO_EVENT_NAME,
  LIVE_SOCKET_CLOCK_TICK_EVENT,
  LIVE_SOCKET_EVENT_BUS_EVENT,
  SCHEDULER_TICK_EVENT
} from "./live-demo-events.js";

const BRIDGE_SOURCE = "apps/server/src/lib/live-demo-socket-bridge.ts";

// The supported Socket.IO accessor type, taken straight from the public
// ExprestoRuntime contract: the shared server after listen or undefined.
type LiveSocketServer = NonNullable<ReturnType<ExprestoRuntime["getSocketServer"]>>;

type ClockTickEventPayload = {
  isoTime?: string;
  timeLabel?: string;
  ts?: string;
};

type EventBusDemoPayload = {
  label?: string;
  presetId?: string;
  text?: string;
  tone?: string;
  ts?: string;
};

type WebsocketErrorPayload = StandardEventPayload<{
  error?: string;
  reason?: string;
  requestId?: string;
  stage?: string;
}>;

export type LiveDemoSocketBridgeState = {
  attached: boolean;
  connectedClients: number;
  rejectedHandshakes: number;
};

const bridgeState: LiveDemoSocketBridgeState = {
  attached: false,
  connectedClients: 0,
  rejectedHandshakes: 0
};

function nowIso(): string {
  return new Date().toISOString();
}

export function getLiveDemoSocketBridgeState(): LiveDemoSocketBridgeState {
  return { ...bridgeState };
}

// Relays the shared backend feed onto the framework Socket.IO server. The
// bridge only uses the public runtime.getSocketServer() accessor and the
// runtime EventBus; it never imports framework internals and never attaches
// its own HTTP server. Handshake authentication (JWT, missing_token /
// invalid_token rejections) stays fully owned by the framework.
export function attachLiveDemoSocketBridge(runtime: ExprestoRuntime, eventBus: EventBus): void {
  if (bridgeState.attached) {
    return;
  }

  const io = runtime.getSocketServer();

  if (!io) {
    runtime.logger.app.warn(
      "Live demo socket bridge skipped: runtime.getSocketServer() returned undefined",
      {
        hint: "Set websocket.enabled=true so the shared Socket.IO server exists.",
        source: BRIDGE_SOURCE
      }
    );

    return;
  }

  io.on("connection", socket => {
    bridgeState.connectedClients += 1;

    runtime.logger.app.info("Live demo socket client connected", {
      socketId: socket.id,
      source: BRIDGE_SOURCE
    });

    socket.on("disconnecting", () => {
      bridgeState.connectedClients = Math.max(0, bridgeState.connectedClients - 1);
    });
  });

  // Surface documented handshake rejections (missing_token, invalid_token)
  // with their reason so operators and the smoke test can verify them.
  eventBus.on<WebsocketErrorPayload>("expresto-server.websocket.error", payload => {
    bridgeState.rejectedHandshakes += 1;

    runtime.logger.app.warn("Live demo socket handshake rejected", {
      reason: payload.reason ?? "unknown",
      requestId: payload.requestId,
      source: BRIDGE_SOURCE,
      stage: payload.stage ?? "handshake"
    });
  });

  eventBus.on<ClockTickEventPayload>(SCHEDULER_TICK_EVENT, payload => {
    const recordedAt = payload.ts ?? nowIso();
    const timeLabel = payload.timeLabel ?? recordedAt;

    io.emit(
      LIVE_SOCKET_CLOCK_TICK_EVENT,
      createEventPayload(BRIDGE_SOURCE, {
        isoTime: payload.isoTime ?? recordedAt,
        kind: "clock-tick",
        recordedAt,
        source: BRIDGE_SOURCE,
        summary: `clock-tick · ${timeLabel} · scheduler`,
        timeLabel
      })
    );
  });

  eventBus.on<EventBusDemoPayload>(EVENT_SYSTEM_DEMO_EVENT_NAME, payload => {
    const recordedAt = payload.ts ?? nowIso();
    const label = payload.label ?? "message";

    io.emit(
      LIVE_SOCKET_EVENT_BUS_EVENT,
      createEventPayload(BRIDGE_SOURCE, {
        kind: "event-bus-demo",
        label,
        presetId: payload.presetId ?? "message",
        recordedAt,
        source: BRIDGE_SOURCE,
        summary: `event-bus-demo · ${label} · ${payload.text ?? ""}`.trim(),
        text: payload.text ?? ""
      })
    );
  });

  bridgeState.attached = true;

  runtime.logger.app.info("Live demo socket bridge attached", {
    path: runtime.config.websocket?.path ?? "/socket.io",
    source: BRIDGE_SOURCE
  });
}
