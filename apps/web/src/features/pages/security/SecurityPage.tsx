import { useSecurityRuntime } from "../../hooks/useSecurityRuntime";
import { EventFeed } from "../../widgets/EventFeed";
import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource, SimulatedChip } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";
import type { SecurityTrace, SecurityTraceStage } from "../../../lib/security-runtime";

const TOKEN_SOURCES = [
  {
    label: "1. socket.handshake.auth.token",
    note: "Socket.IO auth payload. The workspace client uses this source, so the live socket below reports it as the active one."
  },
  {
    label: "2. socket.handshake.query.token",
    note: "Query parameter on the connection URL. Works with transports that cannot send headers."
  },
  {
    label: "3. Authorization: Bearer header",
    note: "Same bearer credential as on the HTTP path; last in the documented precedence."
  }
];

function stageIcon(stage: SecurityTraceStage, entry: { detail: string } | undefined, isBlockingStage: boolean): string {
  if (!entry) {
    return "·";
  }

  return isBlockingStage ? "✗" : "✓";
}

function resultTone(result: SecurityTrace["result"]): string {
  if (result === "allowed") {
    return " feature-badge";
  }

  if (result === "denied") {
    return " feature-badge feature-badge--danger";
  }

  return " feature-badge feature-badge--muted";
}

function PipelineTraceCard({ trace, stages }: { stages: SecurityTraceStage[]; trace: SecurityTrace }) {
  const reachedStages = new Set(trace.stages.map(entry => entry.stage));

  return (
    <div className="pipeline-trace" key={trace.id}>
      <div className="pipeline-trace__header">
        <strong>
          {trace.method} {trace.path}
        </strong>
        <span className={`feature-badge feature-badge--muted`}>mode: {trace.mode}</span>
        <span className={`pipeline-trace__result${resultTone(trace.result)}`}>
          {trace.result === "in-progress"
            ? "in progress"
            : `${trace.result}${trace.status !== undefined ? ` · ${trace.status}` : ""}`}
        </span>
      </div>

      <div className="pipeline-stages">
        {stages.map(stage => {
          const entry = trace.stages.find(item => item.stage === stage);
          const isBlockingStage =
            trace.result === "denied" &&
            entry !== undefined &&
            trace.stages[trace.stages.length - 1]?.stage === stage;

          return (
            <span
              className={`pipeline-stage${entry ? " pipeline-stage--reached" : ""}${
                isBlockingStage ? " pipeline-stage--denied" : ""
              }`}
              key={stage}
              title={entry ? `${entry.detail} (${entry.recordedAt})` : "not reached"}
            >
              {stageIcon(stage, entry, isBlockingStage)} {stage}
            </span>
          );
        })}
      </div>

      {trace.error ? <p className="pipeline-trace__error">decision error: {trace.error}</p> : null}

      <ol className="pipeline-trace__log">
        {trace.stages.map(entry => (
          <li key={`${trace.id}-${entry.stage}-${entry.recordedAt}`}>
            <strong>{entry.stage}</strong> · {entry.detail}
            <span className="preview-feed-item__meta"> {entry.recordedAt}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function SecurityPage({ live, runtimeSnapshot, session }: FeaturePageProps) {
  const security = useSecurityRuntime(session.token);
  const source = resolveDataSource(runtimeSnapshot);

  if (!security.runtime) {
    return (
      <RuntimeStatePanel
        errorMessage={security.errorMessage}
        featureTitle="security"
        loadState={security.loadState}
      />
    );
  }

  const config = security.runtime.config;
  const counters = security.runtime.counters;
  const callResult = security.callResult;

  // Match the hook decision for the last UI call: the newest finished trace
  // for the same path that started at or after the call was issued.
  const matchedTrace =
    callResult === null
      ? null
      : (security.runtime.recentTraces.find(
          trace =>
            trace.finishedAt !== null &&
            trace.startedAt >= callResult.recordedAt &&
            (callResult.kind === "permitted"
              ? trace.path.endsWith("/permitted")
              : callResult.kind === "forbidden"
                ? trace.path.endsWith("/forbidden")
                : trace.path.endsWith("/auth/session"))
        ) ?? null);

  const tokenSource = live.runtime?.websocket.lastTokenSource ?? null;

  return (
    <div className="demo-stack">
      <StatusStrip
        cards={[
          {
            label: "Pipeline hooks",
            note: config.pipelineStages.join(" → "),
            value: "beforeAuth / afterAuth / beforeAuthorize / afterAuthorize"
          },
          {
            label: "Decision event",
            note: "Emitted once per matched request as the final pipeline decision.",
            value: config.decisionEvent
          },
          {
            label: "Lab decisions",
            note: `Deny rule: ${config.authorizeDenyPath}`,
            value: `${counters.allowed} allowed / ${counters.denied} denied`
          },
          {
            label: "Traced requests",
            note: `Recording scope: ${config.recordingScope.join(", ")}`,
            value: counters.tracedRequests
          }
        ]}
        source={source}
      />

      <div className="demo-button-row">
        <button
          className="secondary-button"
          disabled={security.pendingCall !== null}
          onClick={() => security.runCall("permitted")}
          type="button"
        >
          {security.pendingCall === "permitted" ? "Calling..." : "Call permitted resource"}
        </button>
        <button
          className="secondary-button"
          disabled={security.pendingCall !== null}
          onClick={() => security.runCall("forbidden")}
          type="button"
        >
          {security.pendingCall === "forbidden" ? "Calling..." : "Call forbidden resource"}
        </button>
        <button
          className="secondary-button"
          disabled={security.pendingCall !== null}
          onClick={() => security.runCall("session-valid")}
          type="button"
        >
          {security.pendingCall === "session-valid" ? "Calling..." : "Session (valid token)"}
        </button>
        <button
          className="secondary-button"
          disabled={security.pendingCall !== null}
          onClick={() => security.runCall("session-invalid")}
          type="button"
        >
          {security.pendingCall === "session-invalid" ? "Calling..." : "Session (invalid token)"}
        </button>
      </div>

      {security.errorMessage ? (
        <div className="inline-message inline-message--error">{security.errorMessage}</div>
      ) : null}

      {callResult ? (
        <div className="detail-grid">
          <div className="detail-card">
            <span className="detail-card__label">
              HTTP response {callResult.simulated === true ? <SimulatedChip /> : null}
            </span>
            <strong>
              {callResult.httpStatus} · {callResult.ok ? "delivered" : "rejected"}
            </strong>
            <p>
              {callResult.simulated === true
                ? "Preview simulation: the offline pipeline twin recorded this decision; no live server was contacted."
                : callResult.label}
            </p>
          </div>
          <div className="detail-card">
            <span className="detail-card__label">Hook decision ({config.decisionEvent})</span>
            <strong>
              {matchedTrace
                ? `${matchedTrace.result}${matchedTrace.status !== undefined ? ` · ${matchedTrace.status}` : ""}`
                : "waiting for the decision event..."}
            </strong>
            <p>
              {matchedTrace?.error
                ? `error: ${matchedTrace.error}`
                : "Response status and pipeline decision are recorded independently and shown side by side."}
            </p>
          </div>
        </div>
      ) : (
        <div className="inline-message">
          Run one of the demo calls to compare the HTTP response with the recorded hook decision.
        </div>
      )}

      <div className="pipeline-trace-list">
        {security.runtime.recentTraces.map(trace => (
          <PipelineTraceCard key={trace.id} stages={config.pipelineStages} trace={trace} />
        ))}
      </div>

      <EventFeed
        cap={6}
        emptyBody="Run a login or one of the demo calls to create the first visible pipeline decision."
        emptyTitle="No security decisions yet"
        entries={security.runtime.recentTraces
          .filter(trace => trace.finishedAt !== null)
          .map(trace => ({
            detail: trace.error ? `status ${trace.status} · ${trace.error}` : `status ${trace.status ?? "200"}`,
            key: `decision-${trace.id}`,
            time: trace.finishedAt ?? trace.startedAt,
            title: `${trace.result} · ${trace.method} ${trace.path}`
          }))}
        source={source}
      />

      <div className="detail-grid">
        {TOKEN_SOURCES.map(entry => (
          <div className="detail-card" key={entry.label}>
            <span className="detail-card__label">Handshake token source</span>
            <strong>{entry.label}</strong>
            <p>{entry.note}</p>
          </div>
        ))}
        <div className="detail-card">
          <span className="detail-card__label">Current live connection</span>
          <strong>{tokenSource ?? "no socket connected yet"}</strong>
          <p>
            {tokenSource === null
              ? "The workspace socket opens as soon as the server reports an attached bridge."
              : "Reported by the server bridge from the actual handshake of the last connected client."}
          </p>
        </div>
      </div>
    </div>
  );
}
