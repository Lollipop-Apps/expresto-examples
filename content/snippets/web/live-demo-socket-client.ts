// Excerpt of apps/web/src/lib/live-demo-socket.ts (EX4 state): the N1
// recovery path. socket.io suppresses its automatic reconnect when the
// server force-closes a socket ("io server disconnect", exactly what the
// rate-limit action "disconnect" does), so the client schedules exactly one
// guarded manual reconnect after the damped window (windowMs + 2000ms).
export function connectLiveDemoSocket(token: string, reconnectDampingMs?: number): void {
  if (typeof reconnectDampingMs === "number" && reconnectDampingMs > 0) {
    dampingMs = reconnectDampingMs;
  }

  disconnectLiveDemoSocket();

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

    publishStatus(
      "closed",
      `Socket closed (${reason}). The client will retry automatically unless the server forced the close.`
    );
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

  // Reliability feed entries arrive pre-shaped from the scheduler-demo lib;
  // the entry's server-assigned id deduplicates polling and socket transport.
  nextSocket.on(LIVE_SOCKET_RELIABILITY_EVENT, raw => {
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
