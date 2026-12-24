import {
  LifecycleHook,
  hookManager,
  type EventBus,
  type ExprestoRuntime,
  createEventPayload,
  type StandardEventPayload
} from "expresto-server";
// Type-only import for the Socket.IO socket shape; the bridge still never
// touches socket.io at runtime and only uses the shared server instance the
// framework hands out through runtime.getSocketServer().
import type { Socket } from "socket.io";

import {
  EVENT_SYSTEM_DEMO_EVENT_NAME,
  LIVE_SOCKET_CLOCK_TICK_EVENT,
  LIVE_SOCKET_EVENT_BUS_EVENT,
  LIVE_SOCKET_RATE_LIMITED_EVENT,
  LIVE_SOCKET_RELIABILITY_EVENT,
  RELIABILITY_RELAY_EVENT,
  SCHEDULER_TICK_EVENT
} from "./live-demo-events.js";

const BRIDGE_SOURCE = "apps/server/src/lib/live-demo-socket-bridge.ts";

// The supported Socket.IO accessor type, taken straight from the public
// ExprestoRuntime contract: the shared server after listen or undefined.
type LiveSocketServer = NonNullable<ReturnType<ExprestoRuntime["getSocketServer"]>>;

// Structural shape of the handshake data the bridge reads; the framework
// owns the socket, this only mirrors the documented token precedence fields.
type BridgeSocketHandshake = {
  auth?: { token?: unknown };
  headers?: Record<string, unknown>;
  query?: Record<string, unknown>;
};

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

type RateLimitedPayload = StandardEventPayload<{
  action?: string;
  count?: number;
  ip?: string;
  limit?: number;
  requestId?: string;
  scope?: string;
  socketId?: string;
  windowMs?: number;
}>;

export type WebSocketTokenSource =
  | "auth.token"
  | "query.token"
  | "authorization-header"
  | "unknown";

export type RateLimitedFeedEntry = {
  action: string;
  count: number;
  limit: number;
  recordedAt: string;
  scope: string;
  summary: string;
  windowMs: number;
};

export type LiveDemoSocketBridgeState = {
  attached: boolean;
  connectedClients: number;
  lastTokenSource: WebSocketTokenSource | null;
  rateLimitedEvents: number;
  recentRateLimits: RateLimitedFeedEntry[];
  rejectedHandshakes: number;
};

const bridgeState: LiveDemoSocketBridgeState = {
  attached: false,
  connectedClients: 0,
  lastTokenSource: null,
  rateLimitedEvents: 0,
  recentRateLimits: [],
  rejectedHandshakes: 0
};

const MAX_RATE_LIMIT_ENTRIES = 5;
let shutdownCleanupRegistered = false;
let detachBridge: (() => void) | null = null;

function nowIso(): string {
  return new Date().toISOString();
}

export function getLiveDemoSocketBridgeState(): LiveDemoSocketBridgeState {
  return {
    ...bridgeState,
    recentRateLimits: [...bridgeState.recentRateLimits]
  };
}

// The documented handshake token precedence (websocket.md): auth.token first,
// then query.token, then the Authorization header. The framework authenticates
// the handshake itself; this detection only reports which source the shared
// server would have picked for the connecting socket.
export function resolveHandshakeTokenSource(
  handshake: BridgeSocketHandshake | undefined
): WebSocketTokenSource {
  if (!handshake) {
    return "unknown";
  }

  if (typeof handshake.auth?.token === "string" && handshake.auth.token.length > 0) {
    return "auth.token";
  }

  if (typeof handshake.query?.token === "string" && handshake.query.token.length > 0) {
    return "query.token";
  }

  const header = handshake.headers?.authorization;

  if (typeof header === "string" && /^Bearer\s+\S/i.test(header)) {
    return "authorization-header";
  }

  return "unknown";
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

    detachBridge = null;
    bridgeState.attached = false;
  };

  // The EventBus listeners above must not stay attached across a graceful
  // shutdown: cleanup runs on the documented SHUTDOWN lifecycle hook (after
  // scheduler stop, before service shutdown). The attach guard above keeps
  // duplicate attachment impossible, and detach clears the guard cleanly.
  if (!shutdownCleanupRegistered) {
    shutdownCleanupRegistered = true;

    hookManager.on(LifecycleHook.SHUTDOWN, async () => {
      if (!detachBridge) {
        return;
      }

      detachBridge();

      runtime.logger.app.info("Live demo socket bridge detached during shutdown", {
        source: BRIDGE_SOURCE
      });
    });
  }

  runtime.logger.app.info("Live demo socket bridge attached", {
    path: runtime.config.websocket?.path ?? "/socket.io",
    source: BRIDGE_SOURCE
  });
}
