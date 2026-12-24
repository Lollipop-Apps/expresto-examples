const DECISION_EVENT = "expresto-server.security.authorize";
...
  eventBus.on<SecurityAuthorizeEventPayload>(DECISION_EVENT, payload => {
    const path = payload.path ?? "";

    if (!isLabPath(path)) {
      return;
    }

    const key = `${(payload.method ?? "UNKNOWN").toUpperCase()} ${path}`;
    const queue = openTraces.get(key);
    const trace = queue?.shift();
    const result = payload.result === "denied" ? "denied" : "allowed";

    if (!trace) {
...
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
