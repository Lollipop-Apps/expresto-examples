import previewSchedulerLogs from "../../../../content/preview/scheduler-logs.json";

import type {
  SchedulerDemoSection,
  SchedulerReliabilityFeedEntry
} from "./live-demo-runtime";
import { isPreviewMode } from "./live-demo-runtime";

// Scheduler reliability demo client surface (EX4). Arm actions hit the
// JWT-protected demo endpoints; the log probe reads the JWT-protected ops
// log tail so the ctx.logger facet of the contextDemo job becomes verifiable
// from the browser. In the static preview every action has a deterministic
// offline twin that prepends the same feed entries the live server emits.

export type FlakyArmMode = "fail" | "succeed" | "timeout";

export type ArmActionResult = {
  armed: FlakyArmMode | boolean;
  note: string;
  // True only in the offline preview twin: arming wrote to the local mock
  // feed instead of the real scheduler job.
  simulated?: boolean;
};

export type ContextDemoLogLine = {
  level: string;
  message: string;
  ts: string;
};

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

// Preview twin state: deterministic feed entries the buttons inject so the
// static preview shows the same incident shape as a live armed run.
let previewEntryId = 1000;
let previewExtraEntries: SchedulerReliabilityFeedEntry[] = [];

function previewNow(): string {
  return new Date().toISOString();
}

function pushPreviewEntry(entry: Omit<SchedulerReliabilityFeedEntry, "id">): void {
  previewExtraEntries = [
    { ...entry, id: previewEntryId++ },
    ...previewExtraEntries
  ].slice(0, 14);
}

export function getPreviewReliabilityEntries(): SchedulerReliabilityFeedEntry[] {
  return previewExtraEntries;
}

// Merge helper used by the scheduler page: preview-injected entries lead the
// snapshot feed (live mode returns the snapshot feed untouched, socket
// entries are merged separately by the live runtime hook).
export function mergeSchedulerDemoSection(section: SchedulerDemoSection): SchedulerDemoSection {
  if (!isPreviewMode() || previewExtraEntries.length === 0) {
    return section;
  }

  const seen = new Set(section.feed.map(entry => entry.id));
  const extra = previewExtraEntries.filter(entry => !seen.has(entry.id));

  return {
    ...section,
    feed: [...extra, ...section.feed].slice(0, 30)
  };
}

export async function armFlakyDemoRun(mode: FlakyArmMode, token: string): Promise<ArmActionResult> {
  if (isPreviewMode()) {
    const ts = previewNow();

    if (mode === "fail") {
      pushPreviewEntry({
        attempt: 1,
        detail: "attempt 1/3 failed (cause=error: preview armed failure)",
        event: "scheduler.job.retry",
        delayMs: 1000,
        cause: "error",
        job: "flakyDemo",
        maxAttempts: 3,
        nextAttempt: 2,
        summary: "flakyDemo · retry · delayMs=1000 next attempt 2/3",
        ts
      });
    } else if (mode === "timeout") {
      pushPreviewEntry({
        attempt: 1,
        detail: "attempt 1/3 exceeded its 2000ms timeout; the reentrancy guard was released",
        durationMs: 2001,
        event: "scheduler.job.timeout",
        job: "flakyDemo",
        maxAttempts: 3,
        timeoutMs: 2000,
        summary: "flakyDemo · timeout · attempt 1/3",
        ts
      });
    } else {
      pushPreviewEntry({
        attempts: 3,
        attempt: 3,
        cause: "error",
        detail: "run failed after 3 attempt(s); exhausted=true",
        event: "scheduler.job.error",
        exhausted: true,
        job: "flakyDemo",
        maxAttempts: 3,
        summary: "flakyDemo · error · exhausted=true attempts=3",
        ts
      });
    }

    return {
      armed: mode,
      note: `Preview simulation: the next flakyDemo entry behaves as "${mode}" (the live runtime arms the real scheduler job).`,
      simulated: true
    };
  }

  const response = await fetch("/api/demo/scheduler/arm", {
    body: JSON.stringify({ mode }),
    headers: {
      "content-type": "application/json",
      Authorization: `Bearer ${token}`
    },
    method: "POST"
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  return (await response.json()) as ArmActionResult;
}

export async function armSlowDemoRun(enabled: boolean, token: string): Promise<ArmActionResult> {
  if (isPreviewMode()) {
    if (enabled) {
      pushPreviewEntry({
        detail: "cron trigger collided with the still-running attempt; the reentrancy guard skipped this run",
        event: "scheduler.job.skipped",
        job: "slowDemo",
        reason: "running",
        summary: "slowDemo · skipped · reason=running",
        ts: previewNow()
      });
    }

    return {
      armed: enabled,
      note: enabled
        ? "Preview simulation: the next slowDemo run is slow and colliding cron triggers are skipped (the live runtime arms the real scheduler job)."
        : "Preview simulation: slowDemo disarmed.",
      simulated: true
    };
  }

  const response = await fetch("/api/demo/scheduler/slow", {
    body: JSON.stringify({ enabled }),
    headers: {
      "content-type": "application/json",
      Authorization: `Bearer ${token}`
    },
    method: "POST"
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  return (await response.json()) as ArmActionResult;
}

// Reads the structured application log tail (ops endpoint, JWT) and returns
// the newest ctx.logger lines of the contextDemo job. Each raw line is a
// log4js JSON object; only the operational fields are surfaced.
export async function loadContextDemoLogLines(token: string, lines = 60): Promise<ContextDemoLogLine[]> {
  if (isPreviewMode()) {
    // Static import (bundled into the main chunk): the file:// twin must not
    // depend on fetching an extra dynamic-import chunk from disk.
    const raw = previewSchedulerLogs as unknown as { lines: string[] };

    return raw.lines
      .map(line => parseLogLine(line))
      .filter((entry): entry is ContextDemoLogLine => entry !== null)
      .slice(0, 5);
  }

  const response = await fetch(`/api/__logs/application?lines=${lines}`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  const text = await response.text();

  return text
    .split("\n")
    .map(line => parseLogLine(line))
    .filter((entry): entry is ContextDemoLogLine => entry !== null)
    .reverse()
    .slice(0, 5);
}

function parseLogLine(raw: string): ContextDemoLogLine | null {
  const line = raw.trim();

  if (line.length === 0 || !line.includes("[contextDemo]")) {
    return null;
  }

  try {
    const parsed = JSON.parse(line) as {
      data?: { message?: string };
      level?: { levelStr?: string };
      startTime?: string;
    };

    const message = typeof parsed.data?.message === "string" ? parsed.data.message : "";

    if (!message.includes("[contextDemo]")) {
      return null;
    }

    return {
      level: parsed.level?.levelStr ?? "INFO",
      message,
      ts: parsed.startTime ?? ""
    };
  } catch {
    return null;
  }
}
