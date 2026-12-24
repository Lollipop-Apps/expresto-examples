import { usePluginRuntime } from "../../hooks/usePluginRuntime";
import { EventFeed } from "../../widgets/EventFeed";
import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource, SimulatedChip } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";
import type { PluginScenarioResult, PluginTraceStage } from "../../../lib/plugin-demo-runtime";

const STAGE_LABELS: Record<PluginTraceStage, string> = {
  cleanup: "rollback cleanup",
  controller: "controller mounted",
  initialize: "INITIALIZE",
  service: "service registered",
  "service-shutdown": "service shutdown",
  setup: "setup (before INITIALIZE)",
  shutdown: "SHUTDOWN",
  startup: "STARTUP (active)",
  witness: "authorize witness"
};

// Honest scope statement for the clustering card (Leo 24.12.): the demo
// runtime is single-process with WebSockets enabled; clustering and
// websocket.enabled exclude each other by design, so this stays a
// documentation card with a real config snippet instead of a fake demo.
const CLUSTERING_CARDS = [
  {
    label: "Process model",
    note:
      "The primary process only supervises: it spawns the configured workers, marks worker slot 1 as the scheduler leader, respawns unexpected exits (bounded by maxRestarts), and propagates SIGTERM with a SIGKILL escalation after workerShutdownTimeoutMs. Workers run the normal createServer() bootstrap on the shared port; the primary never serves HTTP."
  },
  {
    label: "Activation path",
    note:
      "Clustering is entered through the bundled CLI bootstrap (node ./node_modules/expresto-server/dist/index.js <config>), not through createServer() itself - importing createServer() always creates one process-local runtime. This demo app boots via createServer(), so it stays single-process by construction."
  },
  {
    label: "Hard boundary",
    note:
      "clustering.md, WebSocket Rule: \"websocket.enabled: true together with cluster.enabled: true is rejected at startup.\" Socket.IO clustering would need a supported adapter plus sticky sessions, which the framework does not claim yet. Use either a single worker with WebSockets or clustered HTTP without WebSockets. The demo runtime runs websocket.enabled=true, so enabling cluster.enabled here would abort startup on purpose."
  },
  {
    label: "Ops stay worker-local",
    note:
      "GET /__health answers with pid and cluster metadata (role, workerId, schedulerLeader) instead of pretending to be aggregated, and Prometheus scrapes of the shared port return one worker-local sample per request. Cluster-wide aggregation belongs in the observability stack. The ops endpoints themselves are demonstrated live on the Metrics & Observability page - this card deliberately does not duplicate that surface."
  }
];

function ScenarioEvidencePanel({ result }: { result: PluginScenarioResult }) {
  const evidence = result.evidence;

  return (
    <div className="demo-stack">
      <div className="inline-message">
        {result.simulated === true ? <SimulatedChip /> : null}{" "}
        {result.simulated === true
          ? `${result.scenario} scenario replayed by the offline twin: all ${evidence?.checks.length ?? 0} recorded checks passed (the preview twin spawns no child process).`
          : result.ok
            ? `${result.scenario} scenario completed: all ${evidence?.checks.length ?? 0} checks passed (child process exit code ${result.exitCode}).`
            : `${result.scenario} scenario reported a problem: ${result.failure ?? "one or more checks failed"} (child process exit code ${result.exitCode}).`}
      </div>

      {evidence ? (
        <div className="detail-grid">
          {evidence.checks.map(check => (
            <div className="detail-card" key={check.name}>
              <span className="detail-card__label">
                <span
                  className={`feature-badge${check.ok ? "" : " feature-badge--danger"}`}
                >
                  {check.ok ? "PASS" : "FAIL"}
                </span>{" "}
                {check.name}
              </span>
              <p>{check.detail}</p>
            </div>
          ))}
        </div>
      ) : null}

      {evidence?.logLines && evidence.logLines.length > 0 ? (
        <pre className="token-viewer">{evidence.logLines.join("\n")}</pre>
      ) : null}

      {evidence?.trace && evidence.trace.length > 0 ? (
        <pre className="token-viewer">
          {evidence.trace
            .map(entry => `${entry.recordedAt}  ${entry.stage.padEnd(16)} ${entry.detail}`)
            .join("\n")}
        </pre>
      ) : null}
    </div>
  );
}

export function PluginSystemPage({ live, runtimeSnapshot, session }: FeaturePageProps) {
  const plugin = usePluginRuntime(session.token);
  const source = resolveDataSource(runtimeSnapshot);

  if (!plugin.runtime) {
    return (
      <RuntimeStatePanel
        errorMessage={plugin.errorMessage}
        featureTitle="plugin system"
        loadState={plugin.loadState}
      />
    );
  }

  const config = plugin.runtime.config;
  const lifecycle = plugin.runtime.lifecycle;
  const witness = lifecycle.witness;
  const labResult = plugin.labResult;

  return (
    <div className="demo-stack">
      <StatusStrip
        cards={[
          {
            label: "Loaded plugin",
            note: config.loadOrder,
            value: config.name
          },
          {
            label: "Plugin effects",
            note: "service via ctx.registerService, route via ctx.registerController",
            value: `${config.serviceName} + ${config.route}`
          },
          {
            label: "Authorize witness",
            note: `subscribed to ${config.decisionEvent}; lab decisions relayed as ${config.relayEvent}`,
            value: `${witness.observed} decisions witnessed`
          },
          {
            label: "Lifecycle state",
            note: "trace below is recorded by the plugin itself at load, activation, and shutdown",
            value: lifecycle.activated === true ? "active" : "loading"
          },
          {
            label: "Boot order",
            note: `first-occurrence ledger captured at plugin boot (setup ${
              lifecycle.boot.recordedAt.setup ?? "?"
            }, INITIALIZE ${lifecycle.boot.recordedAt.initialize ?? "?"}, STARTUP ${
              lifecycle.boot.recordedAt.startup ?? "?"
            }); unlike the trace ring it never rotates out with witness traffic`,
            value: lifecycle.boot.order.join(" → ")
          }
        ]}
        source={source}
      />

      <div className="demo-button-row">
        <button
          className="secondary-button"
          disabled={plugin.pendingLab !== null}
          onClick={() => plugin.runLab("allowed")}
          type="button"
        >
          {plugin.pendingLab === "allowed" ? "Waiting..." : "Trigger allowed lab decision"}
        </button>
        <button
          className="secondary-button"
          disabled={plugin.pendingLab !== null}
          onClick={() => plugin.runLab("denied")}
          type="button"
        >
          {plugin.pendingLab === "denied" ? "Waiting..." : "Trigger denied lab decision (403)"}
        </button>
      </div>

      {labResult ? (
        <div className="inline-message">
          {labResult.simulated === true ? <SimulatedChip /> : null} Lab decision triggered: HTTP{" "}
          {labResult.httpStatus} on {labResult.kind === "allowed" ? "the permitted resource" : "the forbidden resource"};
          {labResult.simulated === true
            ? " the offline twin recorded the closing witness entry against local mock state."
            : ` the plugin witnessed the closing ${config.decisionEvent} event and the Security page trace gained a pluginWitness stage.`}
        </div>
      ) : null}

      {witness.lastEvent ? (
        <div className="detail-card">
          <span className="detail-card__label">Last witnessed decision</span>
          <strong>
            {witness.lastEvent.result} · {witness.lastEvent.method} {witness.lastEvent.path}
            {witness.lastEvent.status !== undefined ? ` · ${witness.lastEvent.status}` : ""}
          </strong>
          <p>observed at {witness.lastEvent.observedAt} by the plugin's EventBus subscription.</p>
        </div>
      ) : null}

      <EventFeed
        cap={10}
        emptyBody="The plugin has not recorded a lifecycle event yet. Trigger any demo request (for example a login) and the authorize decisions stream in here."
        emptyTitle="No plugin lifecycle events"
        entries={lifecycle.trace.map((entry, index) => ({
          detail: entry.detail,
          key: `${entry.recordedAt}-${index}`,
          time: entry.recordedAt,
          title: `${entry.plugin} · ${STAGE_LABELS[entry.stage] ?? entry.stage}`
        }))}
        source={source}
      />

      <div className="demo-button-row">
        <button
          className="secondary-button"
          disabled={plugin.pendingScenario !== null}
          onClick={() => plugin.runScenario("rollback")}
          type="button"
        >
          {plugin.pendingScenario === "rollback"
            ? "Running rollback scenario..."
            : "Run rollback scenario (broken plugin)"}
        </button>
        <button
          className="secondary-button"
          disabled={plugin.pendingScenario !== null}
          onClick={() => plugin.runScenario("graceful")}
          type="button"
        >
          {plugin.pendingScenario === "graceful"
            ? "Running graceful shutdown scenario..."
            : "Run graceful shutdown scenario"}
        </button>
      </div>

      {plugin.errorMessage ? (
        <div className="inline-message inline-message--error">{plugin.errorMessage}</div>
      ) : null}

      {plugin.scenarioResult ? (
        <ScenarioEvidencePanel result={plugin.scenarioResult} />
      ) : (
        <div className="inline-message">
          Both scenarios spawn a real child process against the installed framework. Rollback boots
          a runtime with [plugin-demo, broken-demo]: the second plugin throws and the runner asserts
          the documented rollback contract (reverse-order cleanup, removed services and
          subscriptions, no activation, port never bound). Graceful boots a worker with the plugin,
          probes its route over HTTP, sends SIGTERM, and streams the live
          register → activate → deactivate trace.
        </div>
      )}

      <div className="highlight-grid">
        {CLUSTERING_CARDS.map(card => (
          <div className="highlight-card" key={card.label}>
            <strong>{card.label}.</strong> {card.note}
          </div>
        ))}
      </div>
    </div>
  );
}
