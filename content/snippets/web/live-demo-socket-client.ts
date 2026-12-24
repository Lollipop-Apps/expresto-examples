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
