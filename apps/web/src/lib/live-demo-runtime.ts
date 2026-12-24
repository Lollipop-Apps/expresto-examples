import previewLiveDemoRuntime from "../../../../content/preview/live-runtime.json";

export type SchedulerReliabilityEventKind =
  | "scheduler.job.error"
  | "scheduler.job.retry"
  | "scheduler.job.skipped"
  | "scheduler.job.start"
  | "scheduler.job.success"
  | "scheduler.job.timeout"
  | "services.status.changed";

export type SchedulerReliabilityFeedEntry = {
  attempts?: number;
  attempt?: number;
  cause?: string;
  delayMs?: number;
  detail?: string;
  durationMs?: number;
  event: SchedulerReliabilityEventKind;
  exhausted?: boolean;
  id: number;
  job?: string;
  maxAttempts?: number;
  name?: string;
  nextAttempt?: number;
  reason?: string;
  statusFrom?: string;
  statusTo?: string;
  summary: string;
  timeoutMs?: number;
  ts: string;
};

export type ContextDemoFacets = {
  contextRoot: string;
  logLevel: string;
  port: number | string;
  schedulerJobs: number;
  schedulerMode: string;
};

export type SchedulerDemoSection = {
  contextDemo: {
    emissions: number;
    lastEmission: {
      facets: ContextDemoFacets;
      logMessage: string;
      ts: string;
    } | null;
    logProbeHint: string;
  };
  counters: {
    errors: number;
    retries: number;
    skipped: number;
    statusChanged: number;
    timeouts: number;
  };
  feed: SchedulerReliabilityFeedEntry[];
  jobs: {
    context: { cron: string; enabled: boolean };
    flaky: {
      armed: "fail" | "succeed" | "timeout";
      backoff: { baseMs: number; maxMs: number; mode: string };
      cron: string;
      enabled: boolean;
      retry: number;
      timeoutMs: number;
    };
    slow: { armed: boolean; cron: string; enabled: boolean };
  };
  source: string;
};

export type LiveDemoRuntime = {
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
  schedulerDemo: SchedulerDemoSection;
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
    rateLimit: {
      action: string;
      enabled: boolean;
      maxConnectionsPerIp: number | null;
      maxMessagesPerSocket: number | null;
      windowMs: number;
    };
    rateLimitedEvents: number;
    recentRateLimits: Array<{
      action: string;
      count: number;
      limit: number;
      recordedAt: string;
      scope: string;
      summary: string;
      windowMs: number;
    }>;
    rejectedHandshakes: number;
    status: string;
  };
};

export function isPreviewMode(): boolean {
  return window.location.protocol === "file:";
}

// The preview flood twin (live-demo-socket.ts) replays the rate-limit path
// against the recorded websocket config instead of hardcoding limits, so the
// simulated numbers always match the captured snapshot on the page.
export function getPreviewRateLimit(): LiveDemoRuntime["websocket"]["rateLimit"] {
  const recorded = (previewLiveDemoRuntime as LiveDemoRuntime).websocket?.rateLimit;

  return (
    recorded ?? {
      action: "disconnect",
      enabled: true,
      maxConnectionsPerIp: null,
      maxMessagesPerSocket: 20,
      windowMs: 15000
    }
  );
}

async function parseApiError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { message?: string };

    if (typeof data.message === "string" && data.message.length > 0) {
      return data.message;
    }
  } catch {
    return response.statusText || `HTTP ${response.status}`;
  }

  return response.statusText || `HTTP ${response.status}`;
}

export async function loadLiveDemoRuntime(): Promise<LiveDemoRuntime> {
  if (isPreviewMode()) {
    return structuredClone(previewLiveDemoRuntime) as LiveDemoRuntime;
  }

  const response = await fetch("/api/demo/live-demo");

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  return (await response.json()) as LiveDemoRuntime;
}
