import { io, type Socket } from "socket.io-client";

import { isPreviewMode } from "./live-demo-runtime";

// Socket event names mirroring apps/server/src/lib/live-demo-events.ts.
export const LIVE_SOCKET_CLOCK_TICK_EVENT = "expresto-examples.live.clock-tick";
export const LIVE_SOCKET_EVENT_BUS_EVENT = "expresto-examples.live.eventbus-message";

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

export type LiveSocketMessage = LiveSocketClockTickMessage | LiveSocketEventBusMessage;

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
export function connectLiveDemoSocket(token: string): void {
  disconnectLiveDemoSocket();

  if (isPreviewMode()) {
    publishStatus("closed", "Preview mode never opens a live socket.");

    return;
  }

  publishStatus("connecting", "Opening the JWT-protected Socket.IO handshake.");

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
    publishStatus("closed", `Socket closed (${reason}).`);
  });

  nextSocket.on(LIVE_SOCKET_CLOCK_TICK_EVENT, message => {
    notifyMessage(message as LiveSocketClockTickMessage);
  });

  nextSocket.on(LIVE_SOCKET_EVENT_BUS_EVENT, message => {
    notifyMessage(message as LiveSocketEventBusMessage);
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
