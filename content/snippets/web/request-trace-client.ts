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
