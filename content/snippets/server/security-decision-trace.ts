// Excerpt of apps/server/src/lib/security-demo.ts: the framework emits the
// final authorization decision once per matched request; closing the traced
// pipeline with this event is what lets the UI show response status and hook
// decision side by side.
eventBus.on<SecurityAuthorizeEventPayload>("expresto-server.security.authorize", payload => {
  const path = payload.path ?? "";

  if (!isLabPath(path)) {
    return;
  }

  const key = `${(payload.method ?? "UNKNOWN").toUpperCase()} ${path}`;
  const queue = openTraces.get(key);
  const trace = queue?.shift();
  const result = payload.result === "denied" ? "denied" : "allowed";

  if (!trace) {
    return;
  }

  // Authentication failed between beforeAuth and afterAuth: make the
  // internal authenticate stage failure visible in the trace.
  if (
    result === "denied" &&
    trace.stages.some(entry => entry.stage === "beforeAuth") &&
    !trace.stages.some(entry => entry.stage === "afterAuth") &&
    !trace.stages.some(entry => entry.stage === "authenticate")
  ) {
    trace.stages.push({
      detail: `framework credential check failed: ${payload.error ?? "authentication rejected"}`,
      recordedAt: payload.ts ?? nowIso(),
      stage: "authenticate"
    });
  }

  closeTrace(trace, result, payload.status, payload.error);
});
