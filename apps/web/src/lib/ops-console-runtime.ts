import previewOpsConsole from "../../../../content/preview/ops-console.json";

import { isPreviewMode } from "./live-demo-runtime";

// Ops console client surface (EXPSTO-EX5, Metrics & Observability page).
//
// The cockpit reads the untouched framework ops endpoints with the
// workspace JWT (ops.secure = "jwt", fail-closed): /__health, /__services,
// /__routes, /__config, /__loglevel (GET + PUT), /__logs/:type, and the
// /__metrics exposition - since the E7 hardening (framework 1.4.0, ADR-019)
// the metrics endpoint is covered by the same ops policy even though it is
// mounted outside the contextRoot, so it authenticates with the JWT too.
//
// Every fetch returns the full HTTP envelope (status code + parsed body)
// instead of throwing, because the demo's evidence IS the envelope: the
// 200 -> 503 readiness flip, the 401 without credentials, the 400 for an
// invalid log level. Preview mode (file://) simulates the same envelopes
// locally, including the request-id sanitization rules (allowlist + 200
// character cap, UUID fallback), so the static preview stays truthful.

const API_ROOT = "/api";
const METRICS_ENDPOINT = "/__metrics";
const OPS_CONSOLE_SOURCE = "apps/web/src/lib/ops-console-runtime.ts";

export type OpsReadinessMode = "fail" | "hang" | "healthy";

export type OpsTraceMode = "custom" | "missing" | "overlong" | "unsafe";

export type OpsHealthDependency = {
  checked?: boolean;
  detail?: string;
  ok: boolean;
  source: "contributor" | "service";
  status?: string;
};

export type OpsHealthBody = {
  dependencies: Record<string, OpsHealthDependency>;
  liveness: { alive: boolean };
  pid: number;
  readiness: { failedDependencies: string[]; ready: boolean };
  services: string[];
  status: "ok" | "unhealthy";
  uptime: number;
};

// One observed ops response, exactly as the browser saw it.
export type OpsEnvelope = {
  body: unknown;
  fetchedAt: string;
  httpStatus: number;
  label: string;
  // True only in the offline preview twin: the envelope was produced by the
  // local simulation instead of a live HTTP round trip.
  simulated?: boolean;
  withAuth: boolean;
};

export type OpsServiceEntry = {
  dependsOn?: string[];
  health?: { checked?: boolean; detail?: string; ok: boolean; status?: string };
  kind: "lifecycle" | "plain";
  name: string;
  status?: string;
};

export type OpsRouteEntry = {
  method: string;
  path: string;
  secure: string;
  source?: string;
};

export type OpsLogLevelState = { access: string; application: string };

export type OpsMetricsRow = {
  labels: string;
  name: string;
  type: string;
  value: string;
};

export type OpsDemoSnapshot = {
  contributors: string[];
  mode: OpsReadinessMode;
  note: string;
  // True only in the offline preview twin (the readiness toggle is a
  // simulated server mutation there).
  simulated?: boolean;
  slowProbeTimeoutMs: number;
  source: string;
};

export type OpsTraceProbe = {
  echoedId: string | null;
  mode: OpsTraceMode;
  requestIdFromHandler: string | null;
  sentId: string | null;
  // True only in the offline preview twin: the probe was answered by the
  // local sanitizer twin, not by a live request.
  simulated?: boolean;
  status: number;
  ts: string;
};

// Mirrors the framework's sanitizeRequestId (expresto/src/lib/request-context.ts):
// trim, strip everything outside the allowlist, cap at 200 characters, and
// fall back to a generated id when nothing usable remains. Used only by the
// offline preview so the simulated echo matches the real server behavior.
const UNSAFE_REQUEST_ID_CHARS = /[^A-Za-z0-9._~:@/+=-]/g;

export function sanitizeRequestIdPreview(raw: string | null): string | null {
  if (raw === null) {
    return null;
  }

  const sanitized = raw
    .trim()
    .replace(UNSAFE_REQUEST_ID_CHARS, "")
    .slice(0, 200);

  return sanitized.length > 0 ? sanitized : null;
}

export function resolvePreviewTraceId(mode: OpsTraceMode, customValue: string): string | null {
  if (mode === "missing") {
    return null;
  }

  if (mode === "unsafe") {
    return sanitizeRequestIdPreview("ex5!!<> trace #demo");
  }

  if (mode === "overlong") {
    return sanitizeRequestIdPreview(`ex5-overlong-${"x".repeat(260)}`);
  }

  return sanitizeRequestIdPreview(customValue);
}

// The live server answers a missing x-request-id with a generated UUID. The
// preview twin must be format-identical (Giovanni EX5R N3), so it generates a
// real UUIDv4 instead of a literal placeholder string.
function generatePreviewUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);

  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;

  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function parseEnvelope(response: Response, label: string, withAuth: boolean): Promise<OpsEnvelope> {
  const fetchedAt = new Date().toISOString();
  let body: unknown;

  try {
    body = await response.json();
  } catch {
    body = { raw: "non-JSON response body" };
  }

  return { body, fetchedAt, httpStatus: response.status, label, withAuth };
}

// ------------------------------------------------------------
// Preview state (file:// mode): a faithful local twin so every widget,
// including the readiness flip and the loglevel roundtrip, keeps working
// in the static preview build.
// ------------------------------------------------------------

type PreviewState = {
  loglevel: OpsLogLevelState;
  mode: OpsReadinessMode;
  probes: OpsTraceProbe[];
  traceLog: string[];
};

const previewState: PreviewState = {
  loglevel: structuredClone(previewOpsConsole.loglevel) as OpsLogLevelState,
  mode: "healthy",
  probes: [],
  traceLog: []
};

function previewHealthEnvelope(label: string, withAuth: boolean): OpsEnvelope {
  const template = structuredClone(previewOpsConsole.health) as OpsHealthBody;

  if (!withAuth) {
    return {
      body: previewOpsConsole.unauthorized,
      fetchedAt: new Date().toISOString(),
      httpStatus: 401,
      label,
      withAuth
    };
  }

  const failed: string[] = [];

  if (previewState.mode === "fail") {
    template.dependencies.demoPaymentGateway = {
      detail: "armed from the ops console: simulated payment provider outage",
      ok: false,
      source: "contributor"
    };
    failed.push("demoPaymentGateway");
  }

  if (previewState.mode === "hang") {
    template.dependencies.demoSlowProbe = {
      detail: "health contributor 'demoSlowProbe' timed out after 300ms",
      ok: false,
      source: "contributor"
    };
    failed.push("demoSlowProbe");
  }

  template.readiness.ready = failed.length === 0;
  template.readiness.failedDependencies = failed;
  template.status = failed.length === 0 ? "ok" : "unhealthy";

  return {
    body: template,
    fetchedAt: new Date().toISOString(),
    httpStatus: failed.length === 0 ? 200 : 503,
    label,
    withAuth: true
  };
}

function previewAppendTraceLines(probe: OpsTraceProbe): void {
  const completion = JSON.stringify({
    duration: 1.42,
    level: "INFO",
    message: "request completed",
    method: "GET",
    module: "request-lifecycle",
    path: "/api/demo/ops/trace",
    requestId: probe.echoedId,
    status: 200,
    time: probe.ts
  });

  previewState.traceLog = [completion, ...previewState.traceLog].slice(0, 12);

  if (previewState.loglevel.application.toUpperCase() === "DEBUG") {
    previewState.traceLog = [
      JSON.stringify({
        duration: undefined,
        level: "DEBUG",
        message: "ops console trace request handled",
        module: "ops-console-demo",
        requestId: probe.echoedId,
        time: probe.ts
      }),
      ...previewState.traceLog
    ].slice(0, 12);
  }
}

// ------------------------------------------------------------
// Live fetches (all envelopes are returned, never thrown)
// ------------------------------------------------------------

export async function loadOpsDemoSnapshot(): Promise<OpsDemoSnapshot> {
  if (isPreviewMode()) {
    return {
      contributors: ["demoPaymentGateway", "demoSlowProbe"],
      mode: previewState.mode,
      note: previewOpsConsole.demoNote as string,
      simulated: true,
      slowProbeTimeoutMs: 300,
      source: OPS_CONSOLE_SOURCE
    };
  }

  const response = await fetch(`${API_ROOT}/demo/ops`);

  return (await response.json()) as OpsDemoSnapshot;
}

export async function setOpsReadiness(token: string, mode: OpsReadinessMode): Promise<OpsDemoSnapshot> {
  if (isPreviewMode()) {
    previewState.mode = mode;

    return loadOpsDemoSnapshot();
  }

  const response = await fetch(`${API_ROOT}/demo/ops/readiness`, {
    body: JSON.stringify({ mode }),
    headers: {
      "content-type": "application/json",
      Authorization: `Bearer ${token}`
    },
    method: "POST"
  });

  return (await response.json()) as OpsDemoSnapshot;
}

export async function loadOpsHealth(token: string, label: string, withAuth = true): Promise<OpsEnvelope> {
  if (isPreviewMode()) {
    return previewHealthEnvelope(label, withAuth);
  }

  const response = await fetch(`${API_ROOT}/__health`, {
    headers: withAuth ? { Authorization: `Bearer ${token}` } : {}
  });

  return parseEnvelope(response, label, withAuth);
}

export async function loadOpsServices(token: string): Promise<OpsEnvelope> {
  if (isPreviewMode()) {
    return {
      body: previewOpsConsole.services,
      fetchedAt: new Date().toISOString(),
      httpStatus: 200,
      label: "GET /__services",
      withAuth: true
    };
  }

  const response = await fetch(`${API_ROOT}/__services`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  return parseEnvelope(response, "GET /__services", true);
}

export async function loadOpsRoutes(token: string): Promise<OpsEnvelope> {
  if (isPreviewMode()) {
    return {
      body: previewOpsConsole.routes,
      fetchedAt: new Date().toISOString(),
      httpStatus: 200,
      label: "GET /__routes",
      withAuth: true
    };
  }

  const response = await fetch(`${API_ROOT}/__routes`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  return parseEnvelope(response, "GET /__routes", true);
}

export async function loadOpsConfig(token: string): Promise<OpsEnvelope> {
  if (isPreviewMode()) {
    return {
      body: previewOpsConsole.config,
      fetchedAt: new Date().toISOString(),
      httpStatus: 200,
      label: "GET /__config",
      withAuth: true
    };
  }

  const response = await fetch(`${API_ROOT}/__config`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  return parseEnvelope(response, "GET /__config", true);
}

export async function loadLogLevel(token: string): Promise<OpsEnvelope> {
  if (isPreviewMode()) {
    return {
      body: { ...previewState.loglevel },
      fetchedAt: new Date().toISOString(),
      httpStatus: 200,
      label: "GET /__loglevel",
      withAuth: true
    };
  }

  const response = await fetch(`${API_ROOT}/__loglevel`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  return parseEnvelope(response, "GET /__loglevel", true);
}

export async function putLogLevel(token: string, level: string): Promise<OpsEnvelope> {
  if (isPreviewMode()) {
    const accepted = ["off", "fatal", "error", "warn", "info", "debug", "trace"];

    if (!accepted.includes(level.toLowerCase())) {
      return {
        body: { error: { code: "INVALID_LOG_LEVEL", message: `level must be one of: ${accepted.join(", ")}` } },
        fetchedAt: new Date().toISOString(),
        httpStatus: 400,
        label: `PUT /__loglevel (${level})`,
        simulated: true,
        withAuth: true
      };
    }

    previewState.loglevel = {
      access: level.toUpperCase(),
      application: level.toUpperCase()
    };

    return {
      body: { ...previewState.loglevel },
      fetchedAt: new Date().toISOString(),
      httpStatus: 200,
      label: `PUT /__loglevel (${level})`,
      simulated: true,
      withAuth: true
    };
  }

  const response = await fetch(`${API_ROOT}/__loglevel`, {
    body: JSON.stringify({ level }),
    headers: {
      "content-type": "application/json",
      Authorization: `Bearer ${token}`
    },
    method: "PUT"
  });

  return parseEnvelope(response, `PUT /__loglevel (${level})`, true);
}

export async function loadApplicationLog(token: string, lines: number): Promise<string[]> {
  if (isPreviewMode()) {
    return [...previewState.traceLog];
  }

  const response = await fetch(`${API_ROOT}/__logs/application?lines=${lines}`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!response.ok) {
    throw new Error(`Log tail read failed with HTTP ${response.status}.`);
  }

  const text = await response.text();

  return text
    .split("\n")
    .map(line => line.trim())
    .filter(line => line.length > 0);
}

// The Request-Trace widget's core call: send x-request-id (or omit it),
// read the echoed response header back, and show what the handler saw.
export async function probeRequestId(token: string, mode: OpsTraceMode, customValue: string): Promise<OpsTraceProbe> {
  const sentId = resolvePreviewTraceId(mode, customValue);
  const ts = new Date().toISOString();

  if (isPreviewMode()) {
    const echoedId = sentId ?? generatePreviewUuid();
    const probe: OpsTraceProbe = {
      echoedId,
      mode,
      requestIdFromHandler: echoedId,
      sentId,
      simulated: true,
      status: 200,
      ts
    };

    previewState.probes = [probe, ...previewState.probes].slice(0, 6);
    previewAppendTraceLines(probe);

    return probe;
  }

  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };

  if (mode !== "missing") {
    const rawValue =
      mode === "unsafe"
        ? "ex5!!<> trace #demo"
        : mode === "overlong"
          ? `ex5-overlong-${"x".repeat(260)}`
          : customValue;

    headers["x-request-id"] = rawValue;
  }

  const response = await fetch(`${API_ROOT}/demo/ops/trace`, { headers });
  const body = (await response.json().catch(() => ({}))) as { requestId?: string };

  return {
    echoedId: response.headers.get("x-request-id"),
    mode,
    requestIdFromHandler: body.requestId ?? null,
    sentId: mode === "missing" ? null : sentId,
    status: response.status,
    ts
  };
}

// Prometheus exposition parser: sample lines become table rows, the
// preceding # HELP/# TYPE comments become the metric type column.
export function parsePrometheusText(text: string): OpsMetricsRow[] {
  const typeByName = new Map<string, string>();
  const rows: OpsMetricsRow[] = [];

  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();

    if (line.length === 0) {
      continue;
    }

    if (line.startsWith("#")) {
      const typeMatch = /^#\s*TYPE\s+(\S+)\s+(\S+)/.exec(line);

      if (typeMatch) {
        typeByName.set(typeMatch[1], typeMatch[2]);
      }

      continue;
    }

    const separator = line.search(/[\s{]/);
    const name = separator === -1 ? line : line.slice(0, separator);
    const rest = separator === -1 ? "" : line.slice(separator);
    const labelsMatch = /^\{([^}]*)\}/.exec(rest);
    const value = line.slice(line.lastIndexOf(" ") + 1);

    rows.push({
      labels: labelsMatch ? labelsMatch[1] : "",
      name,
      type: typeByName.get(name) ?? "",
      value
    });
  }

  return rows;
}

export async function loadMetricsRows(token: string): Promise<OpsMetricsRow[]> {
  if (isPreviewMode()) {
    return structuredClone(previewOpsConsole.metrics) as OpsMetricsRow[];
  }

  const response = await fetch(METRICS_ENDPOINT, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!response.ok) {
    throw new Error(`Metrics endpoint returned HTTP ${response.status}.`);
  }

  return parsePrometheusText(await response.text());
}
