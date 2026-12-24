import { io, type Socket } from "socket.io-client";

import { isPreviewMode } from "./live-demo-runtime";

// Socket event names mirroring apps/server/src/lib/live-demo-events.ts.
export const LIVE_SOCKET_CLOCK_TICK_EVENT = "expresto-examples.live.clock-tick";
export const LIVE_SOCKET_EVENT_BUS_EVENT = "expresto-examples.live.eventbus-message";
export const LIVE_SOCKET_RATE_LIMITED_EVENT = "expresto-examples.live.rate-limited";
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

export type LiveSocketMessage =
  | LiveSocketClockTickMessage
  | LiveSocketEventBusMessage
  | LiveSocketRateLimitedMessage;

type MessageHandler = (message: LiveSocketMessage) => void;
type StatusHandler = (status: LiveDemoSocketStatus, detail: string) => void;

const messageHandlers = new Set<MessageHandler>();
const statusHandlers = new Set<StatusHandler>();

let socket: Socket | null = null;
let status: LiveDemoSocketStatus = "closed";
let statusDetail = "No live socket has been opened in this session.";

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
export function connectLiveDemoSocket(token: string): void {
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
    publishStatus("open", "Socket open. The framework verified the JWT during the handshake.");
  });

  nextSocket.on("connect_error", error => {
    publishStatus("error", `Handshake failed: ${error.message}`);
  });

  nextSocket.on("disconnect", reason => {
    const explanation =
      reason === "io server disconnect"
        ? "The server closed this socket (for example a rate-limit disconnect)."
        : `Socket closed (${reason}).`;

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
}

export function disconnectLiveDemoSocket(): void {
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
// action "disconnect", without ever touching a socket.
function simulatePreviewFlood(messageCount: number): void {
  const limit = 20;
  const windowMs = 15000;
  const recordedAt = new Date().toISOString();

  publishStatus("open", "Preview simulation: socket treated as open for the flood demo.");

  window.setTimeout(() => {
    const summary = `rate-limit · scope=message · action=disconnect · ${messageCount}/${limit} messages per ${windowMs}ms`;

    notifyMessage({
      action: "disconnect",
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
      "Preview simulation: the server closed this socket (for example a rate-limit disconnect)."
    );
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
