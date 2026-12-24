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

    runtime.logger.app.info("Live demo socket client connected", {
      socketId: socket.id,
      source: BRIDGE_SOURCE,
      tokenSource: bridgeState.lastTokenSource
    });

    socket.on("disconnecting", () => {
      bridgeState.connectedClients = Math.max(0, bridgeState.connectedClients - 1);
    });
  };

  io.on("connection", onConnection);
  unsubscribers.push(() => {
    io.off("connection", onConnection);
  });

  // Surface documented handshake rejections (missing_token, invalid_token)
  // with their reason so operators and the smoke test can verify them.
  // Rejected-handshake counting is deliberately restricted to stage
  // "handshake": runtime-stage errors (rate_limit_error, jwt_not_configured)
  // are real faults but never a rejected client handshake.
  const onWebsocketError = (payload: WebsocketErrorPayload) => {
    const stage = payload.stage ?? "handshake";

    if (stage === "handshake") {
      bridgeState.rejectedHandshakes += 1;

      runtime.logger.app.warn("Live demo socket handshake rejected", {
        reason: payload.reason ?? "unknown",
        requestId: payload.requestId,
        source: BRIDGE_SOURCE,
        stage
      });

      return;
    }

    runtime.logger.app.warn("Live demo socket runtime error (not a rejected handshake)", {
      reason: payload.reason ?? "unknown",
      requestId: payload.requestId,
      source: BRIDGE_SOURCE,
      stage
    });
  };

  unsubscribers.push(eventBus.on<WebsocketErrorPayload>("expresto-server.websocket.error", onWebsocketError));

  // Rate-limit policy rejections only emit this event (no websocket.error),
  // so relay it to the UI feed and keep the last entries in bridge state.
  const onRateLimited = (payload: RateLimitedPayload) => {
    const recordedAt = payload.ts ?? nowIso();
    const entry: RateLimitedFeedEntry = {
      action: payload.action ?? "unknown",
      count: payload.count ?? 0,
      limit: payload.limit ?? 0,
      recordedAt,
      scope: payload.scope ?? "message",
      summary: `rate-limit · scope=${payload.scope ?? "message"} · action=${payload.action ?? "unknown"} · ${payload.count ?? 0}/${payload.limit ?? 0} messages per ${payload.windowMs ?? 0}ms`,
      windowMs: payload.windowMs ?? 0
    };

    bridgeState.rateLimitedEvents += 1;
    bridgeState.recentRateLimits.unshift(entry);
    bridgeState.recentRateLimits.splice(MAX_RATE_LIMIT_ENTRIES);

    runtime.logger.app.warn("Live demo socket rate limited", {
      action: entry.action,
      count: entry.count,
      limit: entry.limit,
      requestId: payload.requestId,
      scope: entry.scope,
      source: BRIDGE_SOURCE
    });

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

  // Scheduler reliability feed (EX4): every recorded scheduler.job.* and
  // services.status.changed entry is pushed as-is. The scheduler-demo lib
  // already shaped the payload; the bridge only transports it.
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
