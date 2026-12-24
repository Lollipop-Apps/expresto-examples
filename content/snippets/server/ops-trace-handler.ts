// apps/server/src/lib/ops-console-demo.ts - Request-Trace handler.
// The framework middleware has already sanitized the client x-request-id,
// echoed it as a response header, and will write one structured completion
// line with requestId + duration. The handler reads the effective id via
// getRequestId and adds one DEBUG line - invisible at the configured INFO
// level, visible the moment /__loglevel switches the runtime to debug.
export function handleOpsTrace(req: ExtRequest): OpsTraceResponse {
  const requestId = getRequestId(req) ?? null;

  runtimeLogger?.app.debug("ops console trace request handled", {
    module: "ops-console-demo",
    requestId: requestId ?? undefined
  });

  return {
    echoHeader: REQUEST_ID_HEADER,
    handledAt: new Date().toISOString(),
    note: "The requestId here is the value the framework middleware resolved from the sanitized x-request-id header (or a generated UUID when the supplied value was unusable).",
    requestId,
    source: OPS_CONSOLE_DEMO_SOURCE
  };
}
