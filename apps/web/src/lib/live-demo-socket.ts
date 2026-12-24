import { io, type Socket } from "socket.io-client";

import { getPreviewRateLimit, isPreviewMode } from "./live-demo-runtime";

// Socket event names mirroring apps/server/src/lib/live-demo-events.ts.
export const LIVE_SOCKET_CLOCK_TICK_EVENT = "expresto-examples.live.clock-tick";
export const LIVE_SOCKET_EVENT_BUS_EVENT = "expresto-examples.live.eventbus-message";
export const LIVE_SOCKET_RATE_LIMITED_EVENT = "expresto-examples.live.rate-limited";
export const LIVE_SOCKET_RELIABILITY_EVENT = "expresto-examples.live.reliability";
export const LIVE_DEMO_FLOOD_EVENT = "expresto-examples.demo.flood";

export type LiveDemoSocketStatus = "connecting" | "open" | "closed" | "error";

export type LiveSocketClockTickMessage = {
  isoTime: string;
  kind: "clock-tick";
  recordedAt: string;
  source: string;
  summary: string;
  timeLabel: string;
};

export type LiveSocketEventBusMessage = {
  kind: "event-bus-demo";
  label: string;
  presetId: string;
  recordedAt: string;
  source: string;
  summary: string;
  text: string;
};

export type LiveSocketRateLimitedMessage = {
  action: string;
  count: number;
  kind: "rate-limited";
  limit: number;
  recordedAt: string;
  scope: string;
  summary: string;
  windowMs: number;
};

// Reliability feed entry relayed by the bridge (scheduler job events and
// services.status.changed). The server assigns the id, so polling and socket
// transport can be deduplicated by it.
export type LiveSocketReliabilityMessage = {
  detail?: string;
  entryId: number;
  event: string;
  kind: "reliability";
  summary: string;
  ts: string;
};

export type LiveSocketMessage =
  | LiveSocketClockTickMessage
  | LiveSocketEventBusMessage
  | LiveSocketRateLimitedMessage
  | LiveSocketReliabilityMessage;

type MessageHandler = (message: LiveSocketMessage) => void;
type StatusHandler = (status: LiveDemoSocketStatus, detail: string) => void;

const messageHandlers = new Set<MessageHandler>();
const statusHandlers = new Set<StatusHandler>();

let socket: Socket | null = null;
let status: LiveDemoSocketStatus = "closed";
let statusDetail = "No live socket has been opened in this session.";

// N1 recovery path: socket.io suppresses its automatic reconnect after the
// server force-closes a socket (disconnect reason "io server disconnect",
// which is exactly what the rate-limit action "disconnect" does). Without a
// recovery path the flood demo would leave the UI on polling forever. The
// client therefore schedules ONE manual reconnect per disconnect episode,
// damped by windowMs + 2s so the rate-limit window has reset when the new
// handshake lands. The budget is the loop guard: a second forced disconnect
// without a successful connect in between stays closed instead of looping.
const AUTO_RECONNECT_BUDGET = 1;
const DEFAULT_DAMPING_MS = 17000; // 15s window + 2s safety margin

let autoReconnectBudget = AUTO_RECONNECT_BUDGET;
let reconnectTimer: number | null = null;
let dampingMs = DEFAULT_DAMPING_MS;

function clearScheduledReconnect(): void {
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function publishStatus(nextStatus: LiveDemoSocketStatus, detail: string): void {
  status = nextStatus;
  statusDetail = detail;

  for (const handler of statusHandlers) {
    handler(status, statusDetail);
  }
}

export function getLiveDemoSocketStatus(): LiveDemoSocketStatus {
  return status;
}

export function getLiveDemoSocketStatusDetail(): string {
  return statusDetail;
}

// Opens the JWT-protected Socket.IO session on the shared origin. The
// framework performs the handshake authentication; missing or invalid
// tokens fail the connect with "Unauthorized" / "Forbidden".
//
// Token source: this client deliberately uses the FIRST documented source,
// `socket.handshake.auth.token`. The documented precedence is auth.token ->
// query.token -> Authorization header; the server bridge reports which
// source the shared server actually saw for the last connection.
//
// reconnectDampingMs: caller passes the live websocket.rateLimit windowMs
// plus a 2s margin so the auto-reconnect never lands inside the still-open
// limit window.
export function connectLiveDemoSocket(token: string, reconnectDampingMs?: number): void {
  if (typeof reconnectDampingMs === "number" && reconnectDampingMs > 0) {
    dampingMs = reconnectDampingMs;
  }

  disconnectLiveDemoSocket();

  if (isPreviewMode()) {
    publishStatus("closed", "Preview mode never opens a live socket.");

    return;
  }

  publishStatus("connecting", "Opening the JWT-protected Socket.IO handshake (auth.token source).");

  const nextSocket = io({
    auth: { token },
    path: "/socket.io",
    reconnection: true,
    transports: ["websocket"]
  });

  socket = nextSocket;

  nextSocket.on("connect", () => {
    // A successful open ends the disconnect episode: the guard budget is
    // refilled, so a later flood can recover once again.
    autoReconnectBudget = AUTO_RECONNECT_BUDGET;
    publishStatus("open", "Socket open. The framework verified the JWT during the handshake.");
  });

  nextSocket.on("connect_error", error => {
    publishStatus("error", `Handshake failed: ${error.message}`);
  });

  nextSocket.on("disconnect", reason => {
    if (reason === "io server disconnect") {
      const windowMs = Math.max(0, dampingMs - 2000);

      if (autoReconnectBudget > 0) {
        autoReconnectBudget -= 1;
        publishStatus(
          "closed",
          `The server closed this socket (rate-limit disconnect). The ${windowMs}ms rate-limit window resets after this disconnect; one automatic reconnect is scheduled in ${dampingMs}ms.`
        );
        clearScheduledReconnect();
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;

          if (socket !== nextSocket) {
            return;
          }

          publishStatus(
            "connecting",
            "Auto-reconnect: reopening the handshake now that the rate-limit window has reset."
          );
          nextSocket.connect();
        }, dampingMs);

        return;
      }

      publishStatus(
        "closed",
        "The server closed this socket again right after the auto-reconnect. The reconnect guard keeps it closed (no reconnect storm); the polling feed keeps running and a manual reconnect is possible via Reconnect."
      );

      return;
    }

    const explanation =
      reason === "io client disconnect"
        ? "Socket closed (client-side disconnect)."
        : `Socket closed (${reason}). The client will retry automatically unless the server forced the close.`;

    publishStatus("closed", explanation);
  });

  nextSocket.on(LIVE_SOCKET_CLOCK_TICK_EVENT, message => {
    notifyMessage(message as LiveSocketClockTickMessage);
  });

  nextSocket.on(LIVE_SOCKET_EVENT_BUS_EVENT, message => {
    notifyMessage(message as LiveSocketEventBusMessage);
  });

  nextSocket.on(LIVE_SOCKET_RATE_LIMITED_EVENT, message => {
    notifyMessage(message as LiveSocketRateLimitedMessage);
  });

  nextSocket.on(LIVE_SOCKET_RELIABILITY_EVENT, raw => {
    // The bridge relays the scheduler-demo entry as-is: the entry's own
    // fields (id, event, summary, detail, ts) are flattened next to the
    // standard envelope fields (ts, source) by createEventPayload.
    const payload = raw as {
      detail?: string;
      event?: string;
      id?: number;
      summary?: string;
      ts?: string;
    };

    if (typeof payload.id !== "number" || typeof payload.event !== "string") {
      return;
    }

    notifyMessage({
      detail: payload.detail,
      entryId: payload.id,
      event: payload.event,
      kind: "reliability",
      summary: payload.summary ?? payload.event,
      ts: payload.ts ?? new Date().toISOString()
    });
  });
}

export function disconnectLiveDemoSocket(): void {
  clearScheduledReconnect();
  autoReconnectBudget = AUTO_RECONNECT_BUDGET;

  if (!socket) {
    return;
  }

  const previousSocket = socket;
  socket = null;

  previousSocket.removeAllListeners();
  previousSocket.disconnect();

  publishStatus("closed", "The live socket connection was closed.");
}

// Sends a burst of custom messages over the open socket. Every inbound
// non-reserved message counts against websocket.rateLimit (message scope),
// so a burst above maxMessagesPerSocket inside windowMs crosses the limit:
// the framework never relays the violating message, emits the edge-triggered
// expresto-server.websocket.ratelimited event, and applies the configured
// action (disconnect or drop). The bridge relays that event back into the
// UI feed, so the flood proves the limit end to end.
export function sendLiveDemoFlood(messageCount: number): number {
  if (isPreviewMode()) {
    simulatePreviewFlood(messageCount);

    return messageCount;
  }

  if (!socket || status !== "open") {
    throw new Error("The live socket is not open yet. Wait for the connection and retry.");
  }

  for (let index = 1; index <= messageCount; index += 1) {
    socket.emit(LIVE_DEMO_FLOOD_EVENT, { seq: index });
  }

  return messageCount;
}

// Deterministic offline twin of the rate-limit path for the static preview:
// the same feed entry and disconnect state the live server produces with
// action "disconnect", including the N1 auto-reconnect recovery after the
// damped window, without ever touching a socket. The limit, window and
// action are read from the captured websocket snapshot (getPreviewRateLimit)
// so the twin replays exactly what the recorded runtime was configured with.
function simulatePreviewFlood(messageCount: number): void {
  const rateLimit = getPreviewRateLimit();
  const limit = rateLimit.maxMessagesPerSocket ?? 20;
  const windowMs = rateLimit.windowMs;
  const action = rateLimit.action;
  const recordedAt = new Date().toISOString();

  publishStatus("open", "Preview simulation: socket treated as open for the flood demo.");

  window.setTimeout(() => {
    const summary = `rate-limit · scope=message · action=${action} · ${messageCount}/${limit} messages per ${windowMs}ms`;

    notifyMessage({
      action,
      count: messageCount,
      kind: "rate-limited",
      limit,
      recordedAt,
      scope: "message",
      summary,
      windowMs
    });

    publishStatus(
      "closed",
      `Preview simulation: the server closed this socket (rate-limit ${action}). The ${windowMs}ms rate-limit window resets after this disconnect; one automatic reconnect is scheduled in ${windowMs + 2000}ms.`
    );

    // N1 twin: the recovery the live client performs after the damped window.
    window.setTimeout(() => {
      publishStatus(
        "open",
        "Preview simulation: auto-reconnect succeeded after the window reset; the tick feed runs again."
      );
    }, 2500);
  }, 120);
}

export function subscribeLiveDemoSocketMessages(handler: MessageHandler): () => void {
  messageHandlers.add(handler);

  return () => {
    messageHandlers.delete(handler);
  };
}

export function subscribeLiveDemoSocketStatus(handler: StatusHandler): () => void {
  statusHandlers.add(handler);
  handler(status, statusDetail);

  return () => {
    statusHandlers.delete(handler);
  };
}

function notifyMessage(message: LiveSocketMessage): void {
  if (!message || typeof message !== "object" || typeof message.kind !== "string") {
    return;
  }

  for (const handler of messageHandlers) {
    handler(message);
  }
}
