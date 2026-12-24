// apps/web/src/lib/ops-console-runtime.ts - request-id probe.
// Sends GET /api/demo/ops/trace with the chosen x-request-id variant
// (custom / unsafe characters / overlong / missing) and reads the echoed
// response header back. The echo is the framework's sanitized value:
// allowlist A-Za-z0-9._~:@/+=-, 200-character cap, UUID fallback when
// nothing usable remains - so the widget can show raw versus effective id.
export async function probeRequestId(token: string, mode: OpsTraceMode, customValue: string): Promise<OpsTraceProbe> {
  const sentId = resolvePreviewTraceId(mode, customValue);
  const ts = new Date().toISOString();

  if (isPreviewMode()) {
    const echoedId = sentId ?? "preview-generated-uuid";
    const probe: OpsTraceProbe = {
      echoedId,
      mode,
      requestIdFromHandler: echoedId,
      sentId,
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
