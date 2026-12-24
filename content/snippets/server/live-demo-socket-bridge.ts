// Excerpt of apps/server/src/lib/live-demo-socket-bridge.ts (EX3 state):
// handshake-error counting is restricted to stage "handshake", rate-limit
// policy events are relayed into the UI feed, and every EventBus listener is
// detached again on the SHUTDOWN lifecycle hook.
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

  io.on("connection", socket => {
    bridgeState.connectedClients += 1;
    bridgeState.lastTokenSource = resolveHandshakeTokenSource(socket.handshake);
    socket.on("disconnecting", () => {
      bridgeState.connectedClients = Math.max(0, bridgeState.connectedClients - 1);
    });
  });

  // Rejected-handshake counting is restricted to stage "handshake";
  // runtime-stage errors are real faults but never rejected handshakes.
  unsubscribers.push(
    eventBus.on<WebsocketErrorPayload>("expresto-server.websocket.error", payload => {
      const stage = payload.stage ?? "handshake";

      if (stage === "handshake") {
        bridgeState.rejectedHandshakes += 1;
      }
    })
  );

  // Rate-limit policy rejections emit only expresto-server.websocket.ratelimited,
  // so the bridge relays them into the shared UI feed.
  unsubscribers.push(
    eventBus.on<RateLimitedPayload>("expresto-server.websocket.ratelimited", payload => {
      bridgeState.rateLimitedEvents += 1;

      io.emit(
        LIVE_SOCKET_RATE_LIMITED_EVENT,
        createEventPayload(BRIDGE_SOURCE, {
          ...toRateLimitEntry(payload),
          kind: "rate-limited"
        })
      );
    })
  );

  unsubscribers.push(eventBus.on<unknown>(SCHEDULER_TICK_EVENT, relayClockTick));
  unsubscribers.push(eventBus.on<unknown>(EVENT_SYSTEM_DEMO_EVENT_NAME, relayEventBusDemo));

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
