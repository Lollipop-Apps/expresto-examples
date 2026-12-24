import {
  type AppConfig,
  type EventBus,
  createEventPayload,
  type StandardEventPayload
} from "expresto-server";

import { CONTEXT_DEMO_EVENT, RELIABILITY_RELAY_EVENT } from "./live-demo-events.js";

// Scheduler reliability demo (EX4, Francesco F6).
//
// The framework scheduler owns timeout, retry, backoff, and the reentrancy
// guard; this module only (a) holds the per-next-run failure modes the UI can
// arm through a protected endpoint, (b) records every documented
// expresto-server.scheduler.job.* event plus expresto-server.services.status.
// changed into one live feed, and (c) captures the contextDemo job's EventBus
// emission so each HookContext facet (logger, config, eventBus) is verifiable
// on the scheduler page.
//
// Recorded entries are additionally emitted on RELIABILITY_RELAY_EVENT so the
// Socket.IO bridge can push them to open client sockets in real time; the
// polling snapshot keeps the same feed as the transport fallback.

const SCHEDULER_DEMO_SOURCE = "apps/server/src/lib/scheduler-demo.ts";

export type FlakyDemoMode = "fail" | "succeed" | "timeout";

export type ReliabilityEventKind =
  | "scheduler.job.error"
  | "scheduler.job.retry"
  | "scheduler.job.skipped"
  | "scheduler.job.start"
  | "scheduler.job.success"
  | "scheduler.job.timeout"
  | "services.status.changed";

export type ReliabilityFeedEntry = {
  attempts?: number;
  attempt?: number;
  cause?: string;
  delayMs?: number;
  detail: string;
  durationMs?: number;
  event: ReliabilityEventKind;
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
  schedulerMode: string;
  schedulerJobs: number;
};

export type ContextDemoEmission = {
  facets: ContextDemoFacets;
  logMessage: string;
  ts: string;
};

export type SchedulerDemoSnapshot = {
  contextDemo: {
    emissions: number;
    lastEmission: ContextDemoEmission | null;
    logProbeHint: string;
  };
  counters: {
    errors: number;
    retries: number;
    skipped: number;
    statusChanged: number;
    timeouts: number;
  };
  feed: ReliabilityFeedEntry[];
  jobs: {
    context: { cron: string; enabled: boolean };
    flaky: {
      armed: FlakyDemoMode;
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

type JobEventPayload = StandardEventPayload<{
  attempt?: number;
  attempts?: number;
  cause?: string;
  delayMs?: number;
  durationMs?: number;
  error?: { message?: string; name?: string };
  exhausted?: boolean;
  job?: string;
  maxAttempts?: number;
  nextAttempt?: number;
  reason?: string;
  timeoutMs?: number;
}>;

type StatusChangedPayload = StandardEventPayload<{
  dependsOn?: string[];
  from?: string;
  name?: string;
  to?: string;
}>;

type ContextDemoPayload = StandardEventPayload<{
  facets?: ContextDemoFacets;
  logMessage?: string;
}>;

// The 2s slowDemo cycle produces ~3 entries per cycle; 40 entries keep the
// last couple of minutes visible so an armed incident does not rotate out
// of the live log while the user is still watching it.
const MAX_FEED_ENTRIES = 40;
const MAX_STATUS_FEED_ENTRIES = 12;
const STATUS_CHANGED_EVENT = "expresto-server.services.status.changed";

// The documented execution events (docs/scheduler.md). The recorded feed
// kind is the event name without the "expresto-server." prefix.
const JOB_EVENTS: Array<{ event: string; kind: ReliabilityEventKind }> = [
  { event: "expresto-server.scheduler.job.error", kind: "scheduler.job.error" },
  { event: "expresto-server.scheduler.job.retry", kind: "scheduler.job.retry" },
  { event: "expresto-server.scheduler.job.skipped", kind: "scheduler.job.skipped" },
  { event: "expresto-server.scheduler.job.start", kind: "scheduler.job.start" },
  { event: "expresto-server.scheduler.job.success", kind: "scheduler.job.success" },
  { event: "expresto-server.scheduler.job.timeout", kind: "scheduler.job.timeout" }
];

// Arm state: each armed mode applies to the next run of its job. One run
// consumes 1 + retry attempts, so the mode is budgeted per attempt: every
// attempt of the armed run sees the same mode, and the following run starts
// clean again (a demo incident is deliberate, not permanent failure noise).
let flakyArmedMode: FlakyDemoMode = "succeed";
let flakyAttemptBudget = 0;
let slowArmed = false;

let feed: ReliabilityFeedEntry[] = [];
// Dedicated status-machine log: the scheduler pages run a 2s cron cycle, so
// sharing one capped feed would rotate the registry status events out while
// the user is still looking at the registry page.
let statusFeed: ReliabilityFeedEntry[] = [];
let nextEntryId = 1;
let contextEmissions = 0;
let lastContextEmission: ContextDemoEmission | null = null;
let runtimeConfig: AppConfig | null = null;
let runtimeEventBus: EventBus | null = null;
let bound = false;

const counters = {
  errors: 0,
  retries: 0,
  skipped: 0,
  statusChanged: 0,
  timeouts: 0
};

function delay(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

// Job-side API: consume hands out the armed mode once per attempt of the
// armed run (budget = 1 + retry from the live config) and returns to
// "succeed" for the next run.
export function consumeFlakyDemoMode(): FlakyDemoMode {
  if (flakyAttemptBudget <= 0) {
    return "succeed";
  }

  flakyAttemptBudget -= 1;

  if (flakyAttemptBudget === 0) {
    const mode = flakyArmedMode;

    flakyArmedMode = "succeed";

    return mode;
  }

  return flakyArmedMode;
}

export async function flakyDemoDelay(ms: number): Promise<void> {
  await delay(ms);
}

export function consumeSlowDemoMode(): boolean {
  const armed = slowArmed;

  slowArmed = false;

  return armed;
}

export function armFlakyDemo(mode: FlakyDemoMode): FlakyDemoMode {
  flakyArmedMode = mode;
  // Budget the arm to exactly one full run: 1 first attempt + retry retries.
  flakyAttemptBudget = mode === "succeed" ? 0 : 1 + (runtimeConfig?.scheduler?.jobs?.flakyDemo?.retry ?? 0);

  if (mode === "succeed") {
    flakyArmedMode = "succeed";
  }

  return flakyArmedMode;
}

export function armSlowDemo(armed: boolean): boolean {
  slowArmed = armed;

  return slowArmed;
}

export function getFlakyDemoArmedMode(): FlakyDemoMode {
  return flakyArmedMode;
}

export function getSlowDemoArmedState(): boolean {
  return slowArmed;
}

// Shared read access to the live event log (scheduler page shows the full
// feed, the registry page reads the dedicated status log).
export function getReliabilityFeed(): ReliabilityFeedEntry[] {
  return feed.map(entry => ({ ...entry }));
}

export function getStatusFeed(): ReliabilityFeedEntry[] {
  return statusFeed.map(entry => ({ ...entry }));
}

function summarizeJobEvent(kind: ReliabilityEventKind, payload: JobEventPayload): {
  detail: string;
  summary: string;
} {
  const job = payload.job ?? "job";
  const attempt = payload.attempt ?? 1;
  const maxAttempts = payload.maxAttempts ?? 1;

  switch (kind) {
    case "scheduler.job.start":
      return {
        detail: `attempt ${attempt} of ${maxAttempts} started`,
        summary: `${job} · start · attempt ${attempt}/${maxAttempts}`
      };
    case "scheduler.job.success":
      return {
        detail: `succeeded on attempt ${attempt}/${maxAttempts} after ${payload.attempts ?? attempt} attempt(s) in ${payload.durationMs ?? 0}ms`,
        summary: `${job} · success · attempt ${attempt}/${maxAttempts}`
      };
    case "scheduler.job.timeout":
      return {
        detail: `attempt ${attempt}/${maxAttempts} exceeded its ${payload.timeoutMs ?? 0}ms timeout after ${payload.durationMs ?? 0}ms; the reentrancy guard was released`,
        summary: `${job} · timeout · attempt ${attempt}/${maxAttempts}`
      };
    case "scheduler.job.retry":
      return {
        detail: `backoff waits ${payload.delayMs ?? 0}ms before attempt ${payload.nextAttempt ?? attempt + 1}/${maxAttempts} (cause=${payload.cause ?? "error"}: ${payload.error?.message ?? "n/a"})`,
        summary: `${job} · retry · delayMs=${payload.delayMs ?? 0} next attempt ${payload.nextAttempt ?? "?"}/${maxAttempts}`
      };
    case "scheduler.job.error":
      return {
        detail: `run failed after ${payload.attempts ?? attempt} attempt(s); exhausted=${String(payload.exhausted ?? false)} cause=${payload.cause ?? "error"} (${payload.error?.message ?? "n/a"})`,
        summary: `${job} · error · exhausted=${String(payload.exhausted ?? false)} attempts=${payload.attempts ?? attempt}`
      };
    case "scheduler.job.skipped":
      return {
        detail:
          payload.reason === "running"
            ? "cron trigger collided with the still-running attempt; the reentrancy guard skipped this run"
            : `skipped with reason=${payload.reason ?? "unknown"}`,
        summary: `${job} · skipped · reason=${payload.reason ?? "unknown"}`
      };
    default:
      return { detail: "", summary: job };
  }
}

function record(entry: Omit<ReliabilityFeedEntry, "id">): void {
  const recorded: ReliabilityFeedEntry = { ...entry, id: nextEntryId++ };

  feed.unshift(recorded);
  feed.splice(MAX_FEED_ENTRIES);

  // Status-machine entries additionally keep their own capped history so
  // the registry page log survives the 2s scheduler cycle noise.
  if (recorded.event === "services.status.changed") {
    statusFeed.unshift(recorded);
    statusFeed.splice(MAX_STATUS_FEED_ENTRIES);
  }

  // Push the same entry over the Socket.IO bridge (best effort like every
  // relay frame; the polling snapshot keeps the authoritative feed).
  void runtimeEventBus?.emit(RELIABILITY_RELAY_EVENT, createEventPayload(SCHEDULER_DEMO_SOURCE, recorded));
}

function onJobEvent(kind: ReliabilityEventKind): (payload: JobEventPayload) => void {
  return payload => {
    const { detail, summary } = summarizeJobEvent(kind, payload);

    if (kind === "scheduler.job.timeout") {
      counters.timeouts += 1;
    } else if (kind === "scheduler.job.retry") {
      counters.retries += 1;
    } else if (kind === "scheduler.job.error") {
      counters.errors += 1;
    } else if (kind === "scheduler.job.skipped") {
      counters.skipped += 1;
    }

    record({
      attempts: payload.attempts,
      attempt: payload.attempt,
      cause: payload.cause,
      delayMs: payload.delayMs,
      detail,
      durationMs: payload.durationMs,
      event: kind,
      exhausted: payload.exhausted,
      job: payload.job,
      maxAttempts: payload.maxAttempts,
      nextAttempt: payload.nextAttempt,
      reason: payload.reason,
      summary,
      timeoutMs: payload.timeoutMs,
      ts: payload.ts ?? new Date().toISOString()
    });
  };
}

export function bindSchedulerDemoRuntime(config: AppConfig, eventBus: EventBus): void {
  runtimeConfig = config;
  runtimeEventBus = eventBus;

  if (bound) {
    return;
  }

  bound = true;

  for (const { event, kind } of JOB_EVENTS) {
    eventBus.on<JobEventPayload>(event, onJobEvent(kind));
  }

  // The registry status machine feeds the same live log: the registry page
  // filters this feed down to status.changed entries (shared event log).
  eventBus.on<StatusChangedPayload>(STATUS_CHANGED_EVENT, payload => {
    const name = payload.name ?? "service";

    counters.statusChanged += 1;

    record({
      detail: `status ${payload.from ?? "starting"} -> ${payload.to ?? "unknown"}`,
      event: "services.status.changed",
      name,
      statusFrom: payload.from,
      statusTo: payload.to,
      summary: `${name} · status.changed · ${payload.from ?? "starting"} -> ${payload.to ?? "unknown"}`,
      ts: payload.ts ?? new Date().toISOString()
    });
  });

  // The contextDemo job proves ctx.eventBus by emitting its captured config
  // facets; keeping the last emission makes the facet verifiable on the page.
  eventBus.on<ContextDemoPayload>(CONTEXT_DEMO_EVENT, payload => {
    if (!payload.facets) {
      return;
    }

    contextEmissions += 1;
    lastContextEmission = {
      facets: payload.facets,
      logMessage: payload.logMessage ?? "",
      ts: payload.ts ?? new Date().toISOString()
    };
  });
}

export function getSchedulerDemoSnapshot(): SchedulerDemoSnapshot {
  const jobs = runtimeConfig?.scheduler?.jobs ?? {};
  const flaky = jobs.flakyDemo;
  const slow = jobs.slowDemo;
  const context = jobs.contextDemo;

  return {
    contextDemo: {
      emissions: contextEmissions,
      lastEmission: lastContextEmission,
      logProbeHint: "GET /api/__logs/application?lines=40 (JWT) shows the job's ctx.logger lines."
    },
    counters: { ...counters },
    feed: feed.map(entry => ({ ...entry })),
    jobs: {
      context: {
        cron: context?.cron ?? "not configured",
        enabled: Boolean(context?.enabled)
      },
      flaky: {
        armed: flakyArmedMode,
        backoff: {
          baseMs: flaky?.backoff?.baseMs ?? 0,
          maxMs: flaky?.backoff?.maxMs ?? 0,
          mode: flaky?.backoff?.mode ?? "fixed"
        },
        cron: flaky?.cron ?? "not configured",
        enabled: Boolean(flaky?.enabled),
        retry: flaky?.retry ?? 0,
        timeoutMs: flaky?.timeout ?? 0
      },
      slow: {
        armed: slowArmed,
        cron: slow?.cron ?? "not configured",
        enabled: Boolean(slow?.enabled)
      }
    },
    source: SCHEDULER_DEMO_SOURCE
  };
}
