import type {
  OpsLogLevelState,
  OpsMetricsRow,
  OpsReadinessMode
} from "../../../lib/ops-console-runtime";
import type { OpsConsoleState } from "../../hooks/useOpsConsoleRuntime";
import type { OpsEnvelope, OpsHealthBody, OpsRouteEntry, OpsServiceEntry } from "../../../lib/ops-console-runtime";
import { SimulatedChip, SourceChip, type DataSource } from "../../widgets/source-chip";

// Ops surface section (EXPSTO-EX5, Francesco F2): the framework ops
// endpoints as one live cockpit on the Metrics & Observability page. Every
// read goes to the untouched /api/__* surface with the workspace JWT; the
// page shows the raw HTTP envelope (status + body) because the envelope is
// the teaching artifact: 200 vs 503 readiness, 401 fail-closed, ***
// redaction, DEBUG lines appearing only after a /__loglevel PUT.

const LOG_LEVELS = ["off", "fatal", "error", "warn", "info", "debug", "trace"];

const READINESS_MODES: Array<{ id: OpsReadinessMode; label: string }> = [
  { id: "healthy", label: "healthy" },
  { id: "fail", label: "fail contributor" },
  { id: "hang", label: "hang contributor" }
];

function statusTone(status: number): string {
  if (status >= 200 && status < 300) {
    return "status-pill status-pill--ready";
  }

  if (status === 503) {
    return "status-pill status-pill--failed";
  }

  if (status >= 400 && status < 500) {
    return "status-pill status-pill--starting";
  }

  return "status-pill status-pill--stopped";
}

function formatTime(iso: string): string {
  return iso.slice(11, 19);
}

function envelopeBody(envelope: OpsEnvelope): string {
  return JSON.stringify(envelope.body, null, 2);
}

function HealthEnvelope({ envelope }: { envelope: OpsEnvelope }) {
  const body = envelope.body as Partial<OpsHealthBody>;
  const isHealthBody = Boolean(body && typeof body === "object" && "readiness" in body);
  const readiness = isHealthBody ? body.readiness : undefined;
  const liveness = isHealthBody ? body.liveness : undefined;

  return (
    <article className="endpoint-card" key={`${envelope.label}-${envelope.fetchedAt}`}>
      <div className="feature-hero-panel__topline">
        <span className={statusTone(envelope.httpStatus)}>{envelope.httpStatus}</span>
        <span className="source-chip">
          {envelope.label} · {formatTime(envelope.fetchedAt)} ·{" "}
          {envelope.withAuth ? "with Bearer JWT" : "no Authorization header"}
        </span>
      </div>
      {isHealthBody && liveness && readiness ? (
        <p>
          liveness.alive={String(liveness.alive)} · readiness.ready={String(readiness.ready)} ·
          failedDependencies=[{readiness.failedDependencies.join(", ")}]
        </p>
      ) : null}
      <pre className="token-viewer">{envelopeBody(envelope)}</pre>
    </article>
  );
}

export function OpsSurfaceSection({ ops, source }: { ops: OpsConsoleState; source: DataSource }) {
  const services =
    ops.servicesEnvelope?.httpStatus === 200
      ? ((ops.servicesEnvelope.body as { services: OpsServiceEntry[] }).services ?? [])
      : [];
  const routes =
    ops.routesEnvelope?.httpStatus === 200 ? (ops.routesEnvelope.body as OpsRouteEntry[]) : [];
  const loglevel = ops.loglevel;
  // The demo snapshot only carries simulated:true in the offline preview;
  // it marks every readiness/loglevel mutation widget on this page.
  const simulatedMutations = ops.snapshot?.simulated === true;

  return (
    <>
      <div className="panel__header">
        <h3>Ops surface</h3>
        <SourceChip source={source} />
        <p>
          One cockpit over the framework ops endpoints, using the hardened policy from the
          security chain: <code>ops.enabled=true</code> with <code>ops.secure=&quot;jwt&quot;</code>.
          Every ops route (health, services, routes, config, loglevel GET+PUT, logs) answers 401
          without the workspace JWT; only <code>/__metrics</code> sits outside the contextRoot and
          outside the ops policy, which is why the metrics table below is the one unauthenticated
          read. Redaction rule: <code>/__health</code> and <code>/__services</code> never serialize
          service instances (credentials, connection strings, payloads cannot leak), and{" "}
          <code>/__config</code> masks every key matching secret|password|token|key plus all{" "}
          <code>auth.basic.users</code> values.
        </p>
      </div>

      {ops.errorMessage ? <p className="inline-message inline-message--error">{ops.errorMessage}</p> : null}

      <div className="demo-button-row">
        <button
          className="secondary-button"
          disabled={ops.pendingAction !== null}
          onClick={ops.unauthorizedProbe}
          type="button"
        >
          {ops.pendingAction === "probe:401"
            ? "Probing..."
            : "Probe /__health without Authorization (expect 401)"}
        </button>
        <button className="secondary-button" onClick={ops.refreshEverything} type="button">
          Refresh ops reads
        </button>
      </div>

      <div className="panel">
        <div className="panel__header">
          <h4>Readiness lab · GET /__health</h4>
          <SourceChip source={source} />
          <p>
            Two explicit HealthContributors of the demo app are registered via{" "}
            <code>addHealthContributor</code> and show up in <code>dependencies</code> with{" "}
            <code>source: &quot;contributor&quot;</code>. &quot;fail contributor&quot; arms{" "}
            <code>demoPaymentGateway</code> to report ok:false, which turns the probe into HTTP 503
            with the name listed in <code>readiness.failedDependencies</code> while{" "}
            <code>liveness.alive</code> stays true (a restart would not fix a failing dependency).
            &quot;hang contributor&quot; lets <code>demoSlowProbe</code> exceed its 300ms
            per-contributor timeout, so /__health still answers instead of blocking (ADR-017).
          </p>
        </div>
        <div className="demo-button-row">
          {READINESS_MODES.map(mode => (
            <button
              className={`secondary-button${ops.snapshot?.mode === mode.id ? " secondary-button--active" : ""}`}
              disabled={ops.pendingAction !== null}
              key={mode.id}
              onClick={() => ops.setMode(mode.id)}
              type="button"
            >
              {ops.pendingAction === `readiness:${mode.id}` ? "Arming..." : mode.label}
            </button>
          ))}
        </div>
        <p>
          Current demo mode: <strong>{ops.snapshot?.mode ?? "loading"}</strong> · contributors:{" "}
          {ops.snapshot?.contributors.join(", ") ?? "loading"}
          {simulatedMutations ? (
            <>
              {" "}
              · <SimulatedChip /> arming is simulated locally: the toggle writes to the mock state
              and the health envelopes below are produced by the offline twin.
            </>
          ) : null}
        </p>
        <div className="demo-surface">
          {ops.healthEnvelopes.length === 0 ? (
            <p>Loading the first /__health envelope...</p>
          ) : (
            ops.healthEnvelopes.map(envelope => <HealthEnvelope envelope={envelope} key={`${envelope.label}-${envelope.fetchedAt}`} />)
          )}
        </div>
      </div>

      <div className="panel">
        <div className="panel__header">
          <h4>Services inventory · GET /__services</h4>
          <SourceChip source={source} />
          <p>
            Registry inventory with the JWT: lifecycle entries carry status, dependsOn and the
            aggregated health report; plain <code>set()</code> entries are listed by name only.
            No instance fields cross this boundary, that is the redaction rule in action.
          </p>
        </div>
        {ops.servicesEnvelope ? (
          <span className={statusTone(ops.servicesEnvelope.httpStatus)}>
            {ops.servicesEnvelope.httpStatus}
          </span>
        ) : null}
        <table className="demo-table">
          <thead>
            <tr>
              <th>Service</th>
              <th>Kind</th>
              <th>Status</th>
              <th>Depends on</th>
              <th>Health</th>
            </tr>
          </thead>
          <tbody>
            {services.map(entry => (
              <tr key={entry.name}>
                <td>{entry.name}</td>
                <td>{entry.kind}</td>
                <td>{entry.status ?? "—"}</td>
                <td>{entry.dependsOn?.join(", ") ?? "—"}</td>
                <td>
                  {entry.health
                    ? `${entry.health.ok ? "ok" : "FAILED"}${entry.health.detail ? ` · ${entry.health.detail}` : ""}`
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel">
        <div className="panel__header">
          <h4>Route registry · GET /__routes</h4>
          <SourceChip source={source} />
          <p>
            Every registered route with method, path, security mode and source. The ops routes
            themselves appear here with <code>secure: &quot;jwt&quot;</code> - the fail-closed
            policy is declared, not incidental.
          </p>
        </div>
        <table className="demo-table">
          <thead>
            <tr>
              <th>Method</th>
              <th>Path</th>
              <th>Secure</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {routes.map(route => (
              <tr key={`${route.method}-${route.path}`}>
                <td>{route.method.toUpperCase()}</td>
                <td>{route.path}</td>
                <td>{route.secure}</td>
                <td>{route.source ?? "unknown"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel">
        <div className="panel__header">
          <h4>Active config · GET /__config (redacted)</h4>
          <SourceChip source={source} />
          <p>
            The live configuration as the runtime sees it. Every secret-like value is masked to{" "}
            <code>***</code> by the ops redaction (key matches secret|password|token|key, plus all
            values under <code>auth.basic.users</code>), so this view is safe to demo.
          </p>
          <p>
            Known framework gap: the framework config singleton is only initialized when the server
            boots with a config file <em>path</em>; a config object passed straight to{" "}
            <code>createServer()</code> would make this route answer 500 &quot;Configuration not
            initialized&quot;. This demo therefore boots from a resolved-config snapshot
            (<code>apps/server/.runtime/middleware.resolved.json</code>, generated at startup and
            gitignored) so <code>GET /__config</code> can serve.
          </p>
        </div>
        <pre className="token-viewer">
          {ops.configEnvelope ? envelopeBody(ops.configEnvelope) : "Loading /__config..."}
        </pre>
      </div>

      <div className="panel">
        <div className="panel__header">
          <h4>Runtime log levels · GET + PUT /__loglevel</h4>
          <SourceChip source={source} />
          <p>
            The only mutating ops endpoint, covered by the same fail-closed JWT policy. A PUT
            changes both framework categories at runtime; it is not persisted, the configured{" "}
            <code>log.level</code> applies again after a restart. Set the level to debug, send a
            Request-Trace probe below, and watch the DEBUG line appear in the log excerpt. The
            Restore button puts the level captured at page load back so the demo never destroys
            the runtime state.
          </p>
          {simulatedMutations ? (
            <p>
              <SimulatedChip /> In the preview the PUT is answered by the local twin: the level
              change takes effect in the mock state (and toggles the simulated DEBUG line below)
              without any server being contacted.
            </p>
          ) : null}
        </div>
        <LogLevelControls ops={ops} loglevel={loglevel} />
        <div className="demo-surface">
          <p>
            <strong>Application log tail</strong> (via GET /__logs/application, last lines):
          </p>
          <pre className="token-viewer">
            {ops.logLines.slice(0, 10).join("\n") || "No log lines read yet."}
          </pre>
        </div>
      </div>

      <div className="panel">
        <div className="panel__header">
          <h4>Prometheus export · GET /__metrics (parsed)</h4>
          <SourceChip source={source} />
          <p>
            The exposition format parsed into a table, auto-refreshing every five seconds.{" "}
            <code>http_requests_total</code> counts your own clicks on this page; the process and
            Node.js metrics (<code>process_*</code>, <code>nodejs_*</code>) come from the
            framework default collectors. Note: this endpoint is mounted outside the contextRoot
            and is not covered by the ops policy - in production, protect it at the proxy layer
            or disable it.
          </p>
        </div>
        <div className="demo-button-row">
          <label className="field">
            <input
              checked={ops.autoRefreshMetrics}
              onChange={event => ops.setAutoRefreshMetrics(event.target.checked)}
              type="checkbox"
            />{" "}
            Auto-refresh (5s)
          </label>
          <span className="source-chip">
            {ops.metricsUpdatedAt ? `Updated ${formatTime(ops.metricsUpdatedAt)}` : "Loading..."}
            {ops.metricsError ? ` · ${ops.metricsError}` : ""}
          </span>
        </div>
        <table className="demo-table">
          <thead>
            <tr>
              <th>Metric</th>
              <th>Type</th>
              <th>Labels</th>
              <th>Value</th>
            </tr>
          </thead>
          <tbody>
            {ops.metricsRows.map((row: OpsMetricsRow, index) => (
              <tr key={`${row.name}-${row.labels}-${index}`}>
                <td>{row.name}</td>
                <td>{row.type}</td>
                <td>{row.labels || "—"}</td>
                <td>{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function LogLevelControls({ ops, loglevel }: { ops: OpsConsoleState; loglevel: OpsLogLevelState | null }) {
  return (
    <div className="demo-button-row">
      <span className="source-chip">
        current: application={loglevel?.application ?? "?"} access={loglevel?.access ?? "?"}
        {ops.loglevelBaseline ? ` · baseline=${ops.loglevelBaseline.application}` : ""}
      </span>
      {LOG_LEVELS.map(level => (
        <button
          className={`secondary-button${loglevel?.application?.toLowerCase() === level ? " secondary-button--active" : ""}`}
          disabled={ops.pendingAction !== null}
          key={level}
          onClick={() => ops.applyLevel(level)}
          type="button"
        >
          {ops.pendingAction === `loglevel:${level}` ? "..." : level}
        </button>
      ))}
      <button
        className="secondary-button"
        disabled={
          ops.pendingAction !== null ||
          !ops.loglevelBaseline ||
          loglevel?.application?.toLowerCase() === ops.loglevelBaseline.application.toLowerCase()
        }
        onClick={ops.restoreLevel}
        type="button"
      >
        Auto-restore baseline ({ops.loglevelBaseline?.application.toLowerCase() ?? "info"})
      </button>
    </div>
  );
}
