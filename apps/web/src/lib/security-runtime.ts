import previewSecurityRuntime from "../../../../content/preview/security.json";

export type SecurityTraceStage =
  | "beforeAuth"
  | "authenticate"
  | "afterAuth"
  | "beforeAuthorize"
  | "security"
  | "afterAuthorize"
  | "pluginWitness";

export type SecurityTraceStageEntry = {
  detail: string;
  recordedAt: string;
  stage: SecurityTraceStage;
};

export type SecurityTrace = {
  error?: string;
  finishedAt: string | null;
  id: number;
  method: string;
  mode: string;
  path: string;
  result: "allowed" | "denied" | "in-progress";
  stages: SecurityTraceStageEntry[];
  startedAt: string;
  status?: number;
};

export type SecurityRuntime = {
  config: {
    authorizeDenyPath: string;
    basicEnabled: boolean;
    decisionEvent: string;
    jwtEnabled: boolean;
    pipelineStages: SecurityTraceStage[];
    recordingScope: string[];
    source: string;
  };
  counters: { allowed: number; denied: number; tracedRequests: number };
  recentTraces: SecurityTrace[];
};

export type SecurityDemoCallKind = "forbidden" | "permitted" | "session-invalid" | "session-valid";

export type SecurityDemoCallResult = {
  httpStatus: number;
  kind: SecurityDemoCallKind;
  label: string;
  ok: boolean;
  recordedAt: string;
  // True only in the offline preview twin: the call was answered by the
  // local pipeline simulation, not by a live HTTP round trip.
  simulated?: boolean;
};

const CALL_LABELS: Record<SecurityDemoCallKind, string> = {
  forbidden: "Forbidden resource (beforeAuthorize deny)",
  permitted: "Permitted resource (beforeAuthorize allow)",
  "session-invalid": "Session with an invalid token",
  "session-valid": "Session with the current valid token"
};

let previewState = structuredClone(previewSecurityRuntime) as SecurityRuntime;
let previewTraceId = 1000;

function isPreviewMode(): boolean {
  return window.location.protocol === "file:";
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

export async function loadSecurityRuntime(): Promise<SecurityRuntime> {
  if (isPreviewMode()) {
    return structuredClone(previewState);
  }

  const response = await fetch("/api/demo/security");

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }

  return (await response.json()) as SecurityRuntime;
}

function previewRequestPath(kind: SecurityDemoCallKind): string {
  switch (kind) {
    case "permitted":
      return "/api/demo/security/permitted";
    case "forbidden":
      return "/api/demo/security/forbidden";
    default:
      return "/api/auth/session";
  }
}

// Offline twin of the live pipeline: the preview records the same stage
// sequence and decision the running server would write for this call.
function simulatePreviewCall(kind: SecurityDemoCallKind): void {
  const now = new Date().toISOString();
  const denied = kind === "forbidden" || kind === "session-invalid";

  const stages: SecurityTraceStageEntry[] = [
    { detail: "secured route, credentials not validated yet", recordedAt: now, stage: "beforeAuth" },
    kind === "session-invalid"
      ? {
          detail: "framework credential check failed: invalid signature",
          recordedAt: now,
          stage: "authenticate"
        }
      : { detail: "framework credential check passed", recordedAt: now, stage: "authenticate" }
  ];

  if (kind !== "session-invalid") {
    stages.push({ detail: "identity demo role=demo-admin", recordedAt: now, stage: "afterAuth" });
    stages.push(
      kind === "forbidden"
        ? { detail: "resource policy: deny (throwing HttpError 403)", recordedAt: now, stage: "beforeAuthorize" }
        : { detail: "resource policy: allow", recordedAt: now, stage: "beforeAuthorize" }
    );

    if (kind !== "forbidden") {
      stages.push({
        detail: "pipeline passed, handing over to the controller",
        recordedAt: now,
        stage: "afterAuthorize"
      });
    }
  }

  // The demo plugin witnesses every closing decision event (live behavior:
  // apps/server/src/plugins/plugin-demo.plugin.ts relays lab-path decisions).
  stages.push({
    detail: `plugin 'plugin-demo' observed the ${denied ? "denied" : "allowed"} decision on expresto-server.security.authorize`,
    recordedAt: now,
    stage: "pluginWitness"
  });

  const trace: SecurityTrace = {
    error:
      kind === "forbidden"
        ? "security demo policy denies this resource"
        : kind === "session-invalid"
          ? "invalid token"
          : undefined,
    finishedAt: now,
    id: previewTraceId++,
    method: "GET",
    mode: "jwt",
    path: previewRequestPath(kind),
    result: denied ? "denied" : "allowed",
    stages,
    startedAt: now,
    status: denied ? 403 : 200
  };

  previewState = {
    ...previewState,
    counters: {
      allowed: previewState.counters.allowed + (denied ? 0 : 1),
      denied: previewState.counters.denied + (denied ? 1 : 0),
      tracedRequests: previewState.counters.tracedRequests + 1
    },
    recentTraces: [trace, ...previewState.recentTraces].slice(0, 8)
  };
}

// Executes one security lab call. The live path performs the real HTTP call
// (the deny case really answers 403 from the hook pipeline); the preview
// path records the deterministic offline twin.
export async function performSecurityDemoCall(
  kind: SecurityDemoCallKind,
  token: string
): Promise<SecurityDemoCallResult> {
  const recordedAt = new Date().toISOString();

  if (isPreviewMode()) {
    simulatePreviewCall(kind);

    return {
      httpStatus: kind === "permitted" || kind === "session-valid" ? 200 : 403,
      kind,
      label: CALL_LABELS[kind],
      ok: kind === "permitted" || kind === "session-valid",
      recordedAt,
      simulated: true
    };
  }

  const url =
    kind === "permitted"
      ? "/api/demo/security/permitted"
      : kind === "forbidden"
        ? "/api/demo/security/forbidden"
        : "/api/auth/session";
  const bearer = kind === "session-invalid" ? "not-a-valid-token" : token;

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${bearer}`
    }
  });

  return {
    httpStatus: response.status,
    kind,
    label: CALL_LABELS[kind],
    ok: response.ok,
    recordedAt
  };
}
