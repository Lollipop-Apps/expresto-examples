import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

export function ServiceRegistryPage({ core, runtimeSnapshot }: FeaturePageProps) {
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
    </div>
  );
}
