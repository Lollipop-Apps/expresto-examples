// Excerpt of apps/server/src/lib/live-demo-socket-bridge.ts (EX4 state):
// handshake-error counting is restricted to stage "handshake", rate-limit
// policy events are relayed into the UI feed, the reliability feed rides as
// a pre-shaped payload, and every EventBus listener is detached again on the
// SHUTDOWN lifecycle hook. All handler bodies are the real inline forms from
// the implementation (no invented helper names).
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

  const unsubscribers: Array<() => void> = [];

  const onConnection = (socket: Socket) => {
    bridgeState.connectedClients += 1;
    bridgeState.lastTokenSource = resolveHandshakeTokenSource(
      socket.handshake as BridgeSocketHandshake
    );

    socket.on("disconnecting", () => {
      bridgeState.connectedClients = Math.max(0, bridgeState.connectedClients - 1);
    });
  };

  io.on("connection", onConnection);
  unsubscribers.push(() => {
    io.off("connection", onConnection);
  });

  // Rejected-handshake counting is restricted to stage "handshake";
  // runtime-stage errors are real faults but never rejected handshakes.
  const onWebsocketError = (payload: WebsocketErrorPayload) => {
    const stage = payload.stage ?? "handshake";

    if (stage === "handshake") {
      bridgeState.rejectedHandshakes += 1;
    }
  };

  unsubscribers.push(
    eventBus.on<WebsocketErrorPayload>("expresto-server.websocket.error", onWebsocketError)
  );

  // Rate-limit policy rejections emit only expresto-server.websocket.ratelimited,
  // so the bridge builds the feed entry inline and relays it into the UI feed.
  const onRateLimited = (payload: RateLimitedPayload) => {
    const entry: RateLimitedFeedEntry = {
      action: payload.action ?? "unknown",
      count: payload.count ?? 0,
      limit: payload.limit ?? 0,
      recordedAt: payload.ts ?? nowIso(),
      scope: payload.scope ?? "message",
      summary: `rate-limit · scope=${payload.scope ?? "message"} · action=${payload.action ?? "unknown"} · ${payload.count ?? 0}/${payload.limit ?? 0} messages per ${payload.windowMs ?? 0}ms`,
      windowMs: payload.windowMs ?? 0
    };

    bridgeState.rateLimitedEvents += 1;
    bridgeState.recentRateLimits.unshift(entry);
    bridgeState.recentRateLimits.splice(MAX_RATE_LIMIT_ENTRIES);

    io.emit(
      LIVE_SOCKET_RATE_LIMITED_EVENT,
      createEventPayload(BRIDGE_SOURCE, {
        ...entry,
        kind: "rate-limited"
      })
    );
  };

  unsubscribers.push(
    eventBus.on<RateLimitedPayload>("expresto-server.websocket.ratelimited", onRateLimited)
  );

  unsubscribers.push(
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
    })
  );

  unsubscribers.push(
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
    })
  );

  // Scheduler reliability feed (EX4): the scheduler-demo lib already shaped
  // the payload; the bridge only transports it to every connected client.
  unsubscribers.push(
    eventBus.on<StandardEventPayload<Record<string, unknown>>>(RELIABILITY_RELAY_EVENT, payload => {
      io.emit(LIVE_SOCKET_RELIABILITY_EVENT, payload);
    })
  );

  bridgeState.attached = true;
  detachBridge = () => {
    for (const unsubscribe of unsubscribers.splice(0)) {
      unsubscribe();
    }

    detachBridge = null;
    bridgeState.attached = false;
  };

  // The EventBus listeners must not stay attached across a graceful
  // shutdown: cleanup runs on the documented SHUTDOWN lifecycle hook.
  if (!shutdownCleanupRegistered) {
    shutdownCleanupRegistered = true;

    hookManager.on(LifecycleHook.SHUTDOWN, async () => {
      if (!detachBridge) {
        return;
      }

      detachBridge();
    });
  }
}
