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
