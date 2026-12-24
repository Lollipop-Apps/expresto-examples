import { LifecycleHook, hookManager, signToken, type AppConfig, type EventBus } from "expresto-server";

import { getSchedulerDemoSnapshot, type SchedulerDemoSnapshot } from "./scheduler-demo.js";

import { EVENT_SYSTEM_DEMO_EVENT_NAME, SCHEDULER_TICK_EVENT } from "./live-demo-events.js";
import { getLiveDemoSocketBridgeState } from "./live-demo-socket-bridge.js";

export { EVENT_SYSTEM_DEMO_EVENT_NAME, SCHEDULER_TICK_EVENT } from "./live-demo-events.js";

export type LiveDemoRateLimitSnapshot = {
  action: string;
  enabled: boolean;
  maxConnectionsPerIp: number | null;
  maxMessagesPerSocket: number | null;
  windowMs: number;
};

export type LiveDemoRateLimitedEntry = {
  action: string;
  count: number;
  limit: number;
  recordedAt: string;
  scope: string;
  summary: string;
  windowMs: number;
};

export type LiveDemoRuntimeResponse = {
  metrics: {
    endpointPath: string;
    sampleLines: string[];
    sampleMetricNames: string[];
    source: string;
    status: "available" | "unavailable";
    updatedAt: string | null;
  };
  scheduler: {
    enabled: boolean;
    intervalLabel: string;
    latestTick: string;
    recentTicks: Array<{
      isoTime: string;
      recordedAt: string;
      source: string;
      timeLabel: string;
    }>;
    source: string;
  };
  schedulerDemo: SchedulerDemoSnapshot;
  transport: {
    messages: Array<{
      kind: "clock-tick" | "event-bus-demo" | "rate-limited";
      recordedAt: string;
      source: string;
      summary: string;
    }>;
    note: string;
    source: string;
    status: string;
  };
  websocket: {
    authMode: string;
    bridgeAttached: boolean;
    connectedClients: number;
    lastTokenSource: string | null;
    note: string;
    path: string;
    rateLimit: LiveDemoRateLimitSnapshot;
    rateLimitedEvents: number;
    recentRateLimits: LiveDemoRateLimitedEntry[];
    rejectedHandshakes: number;
    status: string;
  };
};

type ClockTickPayload = {
  isoTime?: string;
  source?: string;
  timeLabel?: string;
  ts?: string;
};

type EventBusMessagePayload = {
  label?: string;
  source?: string;
  text?: string;
  ts?: string;
};

type TransportFeedEntry = LiveDemoRuntimeResponse["transport"]["messages"][number];
type SchedulerTickEntry = LiveDemoRuntimeResponse["scheduler"]["recentTicks"][number];

const LIVE_DEMO_SOURCE = "apps/server/src/lib/live-demo-runtime.ts";
const DEFAULT_TICK_LABEL = "Waiting for the first tick";
const MAX_RECENT_TICKS = 6;
const MAX_TRANSPORT_MESSAGES = 8;

class LiveDemoFeedService {
  private latestTick = DEFAULT_TICK_LABEL;
  private recentTicks: SchedulerTickEntry[] = [];
  private transportMessages: TransportFeedEntry[] = [];

  private prependLimited<T>(entries: T[], nextEntry: T, maxEntries: number): T[] {
    return [nextEntry, ...entries].slice(0, maxEntries);
  }

  recordEventBusMessage(payload: EventBusMessagePayload): void {
    const recordedAt = payload.ts ?? new Date().toISOString();
    const summary = `event-bus-demo · ${payload.label ?? "message"} · ${payload.text ?? ""}`.trim();

    this.transportMessages = this.prependLimited(
      this.transportMessages,
      {
        kind: "event-bus-demo",
        recordedAt,
        source: payload.source ?? LIVE_DEMO_SOURCE,
        summary
      },
      MAX_TRANSPORT_MESSAGES
    );
  }

  recordSchedulerTick(payload: ClockTickPayload): void {
    const recordedAt = payload.ts ?? new Date().toISOString();
    const timeLabel = payload.timeLabel ?? DEFAULT_TICK_LABEL;
    const isoTime = payload.isoTime ?? recordedAt;

    this.latestTick = timeLabel;
    this.recentTicks = this.prependLimited(
      this.recentTicks,
      {
        isoTime,
        recordedAt,
        source: payload.source ?? LIVE_DEMO_SOURCE,
        timeLabel
      },
      MAX_RECENT_TICKS
    );
    this.transportMessages = this.prependLimited(
      this.transportMessages,
      {
        kind: "clock-tick",
        recordedAt,
        source: payload.source ?? LIVE_DEMO_SOURCE,
        summary: `clock-tick · ${timeLabel} · scheduler`
      },
      MAX_TRANSPORT_MESSAGES
    );
  }

  recordRateLimited(entry: LiveDemoRateLimitedEntry): void {
    this.transportMessages = this.prependLimited(
      this.transportMessages,
      {
        kind: "rate-limited",
        recordedAt: entry.recordedAt,
        source: LIVE_DEMO_SOURCE,
        summary: entry.summary
      },
      MAX_TRANSPORT_MESSAGES
    );
  }

  reset(): void {
    this.latestTick = DEFAULT_TICK_LABEL;
    this.recentTicks = [];
    this.transportMessages = [];
  }

  snapshot() {
    return {
      latestTick: this.latestTick,
      recentTicks: this.recentTicks,
      transportMessages: this.transportMessages
    };
  }
}

const liveDemoFeedService = new LiveDemoFeedService();

let liveDemoHooksRegistered = false;
let liveDemoRuntimeConfig: AppConfig | null = null;
let liveDemoRuntimeBound = false;

function resolveMetricsHost(config: AppConfig): string {
  if (config.host && config.host !== "0.0.0.0") {
    return config.host;
  }

  return "127.0.0.1";
}

function collectMetricNames(metricLines: string[]): string[] {
  const names = new Set<string>();

  for (const line of metricLines) {
    const metricName = line.split(/[{\s]/, 1)[0];

    if (metricName) {
      names.add(metricName);
    }
  }

  return [...names];
}

async function loadMetricsPreview(config: AppConfig): Promise<LiveDemoRuntimeResponse["metrics"]> {
  const endpointPath = config.metrics?.endpoint ?? "/__metrics";
  const metricsUrl = `http://${resolveMetricsHost(config)}:${config.port}${endpointPath}`;

  try {
    // E7 hardening (framework 1.4.0, ADR-019): the metrics exposition is
    // covered by the ops security chain, so even this loopback read of the
    // app's own endpoint needs a bearer token. The server signs a
    // short-lived internal token with the configured jwt secret; setups
    // without jwt auth (ops.secure = "none") keep reading unauthenticated.
    const jwt = config.auth?.jwt;
    const headers: Record<string, string> = {};

    if (jwt?.enabled && jwt.secret) {
      const token = await signToken({ sub: "live-demo-metrics" }, jwt.secret, jwt.algorithm, "1m");

      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(metricsUrl, { headers });

    if (!response.ok) {
      throw new Error(`Metrics endpoint returned ${response.status}.`);
    }

    const text = await response.text();
    const sampleLines = text
      .split("\n")
      .map(line => line.trim())
      .filter(line => line.length > 0 && !line.startsWith("#"))
      .slice(0, 8);

    return {
      endpointPath,
      sampleLines,
      sampleMetricNames: collectMetricNames(sampleLines),
      source: LIVE_DEMO_SOURCE,
      status: "available",
      updatedAt: new Date().toISOString()
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The metrics endpoint could not be read.";

    return {
      endpointPath,
      sampleLines: [message],
      sampleMetricNames: [],
      source: LIVE_DEMO_SOURCE,
      status: "unavailable",
      updatedAt: new Date().toISOString()
    };
  }
}

type RateLimitedEventPayload = {
  action?: string;
  count?: number;
  limit?: number;
  scope?: string;
  ts?: string;
  windowMs?: number;
};

function toRateLimitSnapshot(config: AppConfig | null): LiveDemoRateLimitSnapshot {
  const rateLimit = config?.websocket?.rateLimit;

  return {
    action: rateLimit?.action ?? "disconnect",
    enabled: Boolean(rateLimit?.enabled),
    maxConnectionsPerIp: rateLimit?.maxConnectionsPerIp ?? null,
    maxMessagesPerSocket: rateLimit?.maxMessagesPerSocket ?? null,
    windowMs: rateLimit?.windowMs ?? 60000
  };
}

function rateLimitedSummary(payload: RateLimitedEventPayload): string {
  return `rate-limit · scope=${payload.scope ?? "message"} · action=${payload.action ?? "unknown"} · ${payload.count ?? 0}/${payload.limit ?? 0} messages per ${payload.windowMs ?? 0}ms`;
}

export function registerLiveDemoHooks(): void {
  if (liveDemoHooksRegistered) {
    return;
  }

  liveDemoHooksRegistered = true;

  hookManager.on(LifecycleHook.STARTUP, async context => {
    context.services.set("liveDemoFeed", liveDemoFeedService);
  });
}

export function bindLiveDemoRuntime(config: AppConfig, eventBus: EventBus): void {
  liveDemoRuntimeConfig = config;

  if (liveDemoRuntimeBound) {
    return;
  }

  eventBus.on<ClockTickPayload>(SCHEDULER_TICK_EVENT, payload => {
    liveDemoFeedService.recordSchedulerTick(payload);
  });
  eventBus.on<EventBusMessagePayload>(EVENT_SYSTEM_DEMO_EVENT_NAME, payload => {
    liveDemoFeedService.recordEventBusMessage(payload);
  });
  // Rate-limit policy events belong in the shared backend feed too, so the
  // polling fallback shows the same events as the Socket.IO relay.
  eventBus.on<RateLimitedEventPayload>("expresto-server.websocket.ratelimited", payload => {
    liveDemoFeedService.recordRateLimited({
      action: payload.action ?? "unknown",
      count: payload.count ?? 0,
      limit: payload.limit ?? 0,
      recordedAt: payload.ts ?? new Date().toISOString(),
      scope: payload.scope ?? "message",
      summary: rateLimitedSummary(payload),
      windowMs: payload.windowMs ?? 0
    });
  });

  liveDemoRuntimeBound = true;
}

export async function getLiveDemoRuntime(): Promise<LiveDemoRuntimeResponse> {
  const snapshot = liveDemoFeedService.snapshot();
  const bridge = getLiveDemoSocketBridgeState();
  const schedulerEnabled = Boolean(liveDemoRuntimeConfig?.scheduler?.enabled);
  const metrics = liveDemoRuntimeConfig
    ? await loadMetricsPreview(liveDemoRuntimeConfig)
    : {
        endpointPath: "/__metrics",
        sampleLines: ["The runtime configuration is not available yet."],
        sampleMetricNames: [],
        source: LIVE_DEMO_SOURCE,
        status: "unavailable" as const,
        updatedAt: new Date().toISOString()
      };

  return {
    metrics,
    scheduler: {
      enabled: schedulerEnabled,
      intervalLabel: schedulerEnabled ? "Every 10 seconds" : "Scheduler disabled",
      latestTick: snapshot.latestTick,
      recentTicks: snapshot.recentTicks,
      source: LIVE_DEMO_SOURCE
    },
    schedulerDemo: getSchedulerDemoSnapshot(),
    transport: {
      messages: snapshot.transportMessages,
      note:
        "This combined feed is relayed to authenticated Socket.IO clients by the live bridge; the UI labels every entry with its transport.",
      source: LIVE_DEMO_SOURCE,
      status:
        snapshot.transportMessages.length > 0
          ? "Backend feed active"
          : "Waiting for scheduler or EventBus activity"
    },
    websocket: {
      authMode: liveDemoRuntimeConfig?.auth?.jwt?.enabled ? "jwt" : "not configured",
      bridgeAttached: bridge.attached,
      connectedClients: bridge.connectedClients,
      lastTokenSource: bridge.lastTokenSource,
      note: bridge.attached
        ? "Scheduler ticks and EventBus messages are relayed over the JWT-protected shared Socket.IO server. Rate limiting applies only after successful handshake authentication (ADR-015)."
        : "runtime.getSocketServer() returned undefined; enable websocket.enabled to activate the bridge and keep the UI on its polling fallback.",
      path: liveDemoRuntimeConfig?.websocket?.path ?? "/socket.io",
      rateLimit: toRateLimitSnapshot(liveDemoRuntimeConfig),
      rateLimitedEvents: bridge.rateLimitedEvents,
      recentRateLimits: bridge.recentRateLimits,
      rejectedHandshakes: bridge.rejectedHandshakes,
      status: bridge.attached
        ? `Socket bridge active · ${bridge.connectedClients} live client(s)`
        : "Socket bridge not bound yet"
    }
  };
}
