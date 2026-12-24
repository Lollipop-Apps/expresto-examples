import { useRegistryDemoRuntime } from "../../hooks/useRegistryDemoRuntime";
import { EventFeed } from "../../widgets/EventFeed";
import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource, SimulatedChip, SourceChip } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

function statusClass(status: string | undefined): string {
  if (status === "ready") {
    return "status-pill status-pill--ready";
  }

  if (status === "failed") {
    return "status-pill status-pill--failed";
  }

  if (status === "starting") {
    return "status-pill status-pill--starting";
  }

  return "status-pill status-pill--stopped";
}

export function ServiceRegistryPage({ core, runtimeSnapshot, session }: FeaturePageProps) {
  const demo = useRegistryDemoRuntime(session.token);

  if (!core.runtime) {
    return (
      <RuntimeStatePanel
        errorMessage={core.errorMessage}
        featureTitle="service registry"
        loadState={core.loadState}
      />
    );
  }

  const services = core.runtime.services;
  const source = resolveDataSource(runtimeSnapshot);
  const lifecycle = demo.runtime;
  const lastRun = demo.lastActionResult ?? lifecycle?.lastRun ?? null;

  return (
    <div className="demo-stack">
      <StatusStrip
        cards={[
          {
            label: "Registered services",
            note: services.registeredNames.join(", "),
            value: services.entries.filter(entry => entry.registered).length
          },
          {
            label: "Registry source",
            note: "The services are registered before the workspace pages read them.",
            value: "Lifecycle startup hook"
          },
          {
            label: "Demo status machine",
            note: "startupOrder is the registry's own dependency-resolved start order (dependsOn is fail-closed).",
            value: lifecycle ? lifecycle.startupOrder.join(" -> ") : "loading"
          }
        ]}
        source={source}
      />

      <div className="card-grid">
        {services.entries.map(service => (
          <article className="feature-card" key={service.name}>
            <span className="feature-card__tag">{service.kind}</span>
            <h3>{service.name}</h3>
            <p>{service.summary}</p>
            <ul className="bullet-list bullet-list--compact">
              {service.capabilities.map(capability => (
                <li key={capability}>{capability}</li>
              ))}
            </ul>
            <span className="source-chip">
              {service.registered ? "Registered" : "Missing"} · {service.source}
            </span>
          </article>
        ))}
      </div>

      <div className="panel__header">
        <h3>Lifecycle simulation</h3>
        <SourceChip source={source} />
        <p>
          Three demo services (demoConfigStore -&gt; demoCache -&gt; demoSearchIndex, chained via
          dependsOn) walk the real ServiceRegistry status machine. Every transition below is a real
          expresto-server.services.status.changed event; the broken-dependency run shows the
          fail-closed rule: a dependency that cannot reach ready blocks every dependent service.
        </p>
      </div>

      <div className="demo-button-row">
        <button
          className="secondary-button"
          disabled={demo.pendingAction !== null}
          onClick={() => demo.triggerStartup(false)}
          type="button"
        >
          {demo.pendingAction === "startup:healthy" ? "Running..." : "Run startup (healthy)"}
        </button>
        <button
          className="secondary-button"
          disabled={demo.pendingAction !== null}
          onClick={() => demo.triggerStartup(true)}
          type="button"
        >
          {demo.pendingAction === "startup:broken"
            ? "Running..."
            : "Run startup (broken dependency)"}
        </button>
        <button
          className="secondary-button"
          disabled={demo.pendingAction !== null}
          onClick={() => demo.triggerShutdown()}
          type="button"
        >
          {demo.pendingAction === "shutdown" ? "Stopping..." : "Shutdown all services"}
        </button>
      </div>

      {lastRun ? (
        <div className="inline-message">
          {lastRun.simulated === true ? <SimulatedChip /> : null} Last run {lastRun.mode} at{" "}
          {lastRun.at.slice(11, 19)}Z · order {lastRun.orderUsed.join(" -> ")}
          {lastRun.blockedServices.length > 0
            ? ` · fail-closed blocked: ${lastRun.blockedServices.join(", ")}`
            : " · no service blocked"}
          {lastRun.simulated === true
            ? " · simulated: the offline twin replayed the fail-closed walk against local mock state"
            : ""}
        </div>
      ) : null}

      {demo.errorMessage ? (
        <p className="pipeline-trace__error">{demo.errorMessage}</p>
      ) : null}

      {lifecycle ? (
        <>
          <div className="detail-grid">
            <div className="detail-card">
              <span className="detail-card__label">Status machine (getStatus per service)</span>
              <table className="demo-table">
                <thead>
                  <tr>
                    <th>service</th>
                    <th>status</th>
                    <th>dependsOn</th>
                    <th>state</th>
                  </tr>
                </thead>
                <tbody>
                  {lifecycle.views.map(view => (
                    <tr key={view.name}>
                      <td>{view.name}</td>
                      <td>
                        <span className={statusClass(view.status)}>{view.status ?? "unregistered"}</span>
                      </td>
                      <td>{view.dependsOn.length > 0 ? view.dependsOn.join(", ") : "-"}</td>
                      <td>
                        {view.state.broken ? "armed outage" : `${view.state.entries} entries`}
                        {view.state.blockedBy ? ` · blockedBy ${view.state.blockedBy}` : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="detail-card">
              <span className="detail-card__label">healthAll() report</span>
              <table className="demo-table">
                <thead>
                  <tr>
                    <th>service</th>
                    <th>ok</th>
                    <th>checked</th>
                    <th>detail</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(lifecycle.healthAll).map(([name, report]) => (
                    <tr key={name}>
                      <td>{name}</td>
                      <td>{report.ok ? "yes" : "no"}</td>
                      <td>{report.checked ? "yes" : "no"}</td>
                      <td>
                        {report.detail ?? "-"}
                        {report.status === "stopped" ? " (not started)" : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <EventFeed
            cap={12}
            emptyBody="Run one of the simulations above; each setStatus call emits a services.status.changed event that lands here."
            emptyTitle="No status changes recorded yet"
            entries={lifecycle.statusEvents.map(entry => ({
              detail: entry.detail,
              key: `status-${entry.id}`,
              time: entry.ts,
              title: entry.summary
            }))}
            source={source}
          />
        </>
      ) : null}

      <div className="panel__header">
        <h3>GET /__services (authenticated ops view)</h3>
        <SourceChip source={source} />
        <p>
          The table and the raw JSON are rendered from the same fetched response object, read with
          the workspace JWT. Without the token the endpoint answers 401 (ops surface is fail-closed
          by design), and service instances are never serialized - only names, status, dependsOn,
          and health reports.
        </p>
      </div>

      {demo.opsError ? (
        <p className="pipeline-trace__error">{demo.opsError}</p>
      ) : demo.opsServices ? (
        <>
          <div className="detail-card">
            <span className="detail-card__label">
              Response table ({demo.opsServices.services.length} services)
            </span>
            <table className="demo-table">
              <thead>
                <tr>
                  <th>name</th>
                  <th>kind</th>
                  <th>status</th>
                  <th>dependsOn</th>
                  <th>health</th>
                </tr>
              </thead>
              <tbody>
                {demo.opsServices.services.map(service => (
                  <tr key={service.name}>
                    <td>{service.name}</td>
                    <td>{service.kind}</td>
                    <td>
                      {service.status ? (
                        <span className={statusClass(service.status)}>{service.status}</span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td>
                      {service.dependsOn && service.dependsOn.length > 0
                        ? service.dependsOn.join(", ")
                        : "-"}
                    </td>
                    <td>{service.health ? (service.health.ok ? "ok" : "failing") : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="snippet-block">
            <div className="snippet-block__meta">
              <span>GET /__services · response body (identical to the table above)</span>
              <span>{demo.opsServices.services.length} entries</span>
            </div>
            <pre className="snippet-block__code">
              {JSON.stringify(demo.opsServices, null, 2)}
            </pre>
          </div>
        </>
      ) : (
        <p>Loading the authenticated /__services response...</p>
      )}
    </div>
  );
}
