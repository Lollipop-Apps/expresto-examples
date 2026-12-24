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
    socket.on("disconnecting", () => {
      bridgeState.connectedClients = Math.max(0, bridgeState.connectedClients - 1);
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
}
