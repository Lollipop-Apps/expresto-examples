import { useState } from "react";

import type { OpsTraceMode } from "../../../lib/ops-console-runtime";
import type { OpsConsoleState } from "../../hooks/useOpsConsoleRuntime";
import { SimulatedChip, SourceChip, type DataSource } from "../../widgets/source-chip";

// Request-Trace section (EXPSTO-EX5, Francesco F1): structured logging made
// visible. The widget sends a custom x-request-id to the JWT-protected
// trace route, reads the framework's echoed response header, and then
// surfaces the structured completion line (requestId + duration) from the
// application log via /__logs/application. The unsafe/overlong presets
// demonstrate the sanitization rules (allowlist A-Za-z0-9._~:@/+=- with a
// 200-character cap; anything unusable falls back to a generated UUID).

const TRACE_MODES: Array<{ hint: string; id: OpsTraceMode; label: string }> = [
  {
    hint: "sent verbatim, the framework echoes it back sanitized",
    id: "custom",
    label: "custom value"
  },
  {
    hint: "ex5!!<> trace #demo -> unsafe characters stripped (space, !, <, >, # removed)",
    id: "unsafe",
    label: "unsafe characters"
  },
  {
    hint: "270 characters -> capped at the 200-character limit",
    id: "overlong",
    label: "overlong (270 chars)"
  },
  {
    hint: "no header at all -> the framework generates a UUID and echoes that",
    id: "missing",
    label: "no header (UUID fallback)"
  }
];

export function RequestTraceSection({ ops, source }: { ops: OpsConsoleState; source: DataSource }) {
  const [customValue, setCustomValue] = useState("ex5-demo-trace-001");
  const [mode, setMode] = useState<OpsTraceMode>("custom");

  const latestProbe = ops.probes[0] ?? null;
  const traceLines =
    latestProbe?.echoedId != null
      ? ops.logLines.filter(line => line.includes(latestProbe.echoedId as string))
      : [];

  return (
    <>
      <div className="panel__header">
        <h3>Request trace · structured logging with requestId</h3>
        <SourceChip source={source} />
        <p>
          The framework middleware resolves one requestId per HTTP request: a client-supplied{" "}
          <code>x-request-id</code> is sanitized (trim, strip everything outside the allowlist{" "}
          <code>A-Za-z0-9._~:@/+=-</code>, cap at 200 characters) and only used when something
          usable remains, otherwise a UUID is generated. The effective id is echoed as a response
          header for every request and written into exactly one structured completion line with
          the request <code>duration</code>. Correlating a failing client is then a matter of
          grepping the echoed id in <code>/__logs/application</code>.
        </p>
      </div>

      <div className="demo-surface">
        <div className="demo-button-row">
          {TRACE_MODES.map(entry => (
            <button
              className={`secondary-button${mode === entry.id ? " secondary-button--active" : ""}`}
              key={entry.id}
              onClick={() => setMode(entry.id)}
              type="button"
            >
              {entry.label}
            </button>
          ))}
        </div>
        <p className="source-chip">{TRACE_MODES.find(entry => entry.id === mode)?.hint}</p>
        {mode === "custom" ? (
          <div className="demo-button-row">
            <input
              aria-label="custom x-request-id value"
              className="demo-textarea"
              onChange={event => setCustomValue(event.target.value)}
              value={customValue}
            />
          </div>
        ) : null}
        <div className="demo-button-row">
          <button
            className="primary-button"
            disabled={ops.pendingAction !== null}
            onClick={() => ops.sendTrace(mode, customValue)}
            type="button"
          >
            {ops.pendingAction === `trace:${mode}` ? "Sending..." : "Send GET /api/demo/ops/trace"}
          </button>
        </div>
      </div>

      <table className="demo-table">
        <thead>
          <tr>
            <th>Time</th>
            <th>Mode</th>
            <th>Sent x-request-id (sanitized expectation)</th>
            <th>Echoed response header</th>
            <th>Handler saw requestId</th>
            <th>Status</th>
            <th>
              {ops.probes.some(probe => probe.simulated === true) ? <SimulatedChip /> : null}
            </th>
          </tr>
        </thead>
        <tbody>
          {ops.probes.length === 0 ? (
            <tr>
              <td colSpan={7}>No probes yet - send one to see the echo and the log line.</td>
            </tr>
          ) : (
            ops.probes.map(probe => (
              <tr key={probe.ts}>
                <td>{probe.ts.slice(11, 19)}</td>
                <td>{probe.mode}</td>
                <td>{probe.sentId ?? "(none sent)"}</td>
                <td>
                  <code>{probe.echoedId ?? "missing"}</code>
                </td>
                <td>{probe.requestIdFromHandler ?? "—"}</td>
                <td>
                  <span className={probe.status === 200 ? "status-pill status-pill--ready" : "status-pill status-pill--failed"}>
                    {probe.status}
                  </span>
                </td>
                <td>{probe.simulated === true ? "twin echo" : "live echo"}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <div className="demo-surface">
        <p>
          <strong>Structured log lines for the latest probe</strong> (read live via{" "}
          GET /__logs/application, filtered by the echoed requestId):
        </p>
        <pre className="token-viewer">
          {traceLines.join("\n") ||
            "No matching lines yet - send a probe and wait a moment; the completion line lands when the response finishes. Switch /__loglevel to debug first to also see the handler DEBUG line."}
        </pre>
      </div>
    </>
  );
}
