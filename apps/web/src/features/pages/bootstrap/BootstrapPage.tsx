import { runtimeFeatureCards } from "../../../lib/runtime-snapshot";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource } from "../../widgets/source-chip";
import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import type { FeaturePageProps } from "../page-types";

export function BootstrapPage({ core, runtimeSnapshot }: FeaturePageProps) {
  const source = resolveDataSource(runtimeSnapshot);

  return (
    <div className="demo-stack">
      <div className="card-grid">
        {runtimeFeatureCards.map(card => (
          <article className="feature-card" key={card.title}>
            <span className="feature-card__tag">{card.tag}</span>
            <h3>{card.title}</h3>
            <p>{card.description}</p>
          </article>
        ))}
      </div>

      <StatusStrip
        as="div"
        cards={[
          { label: "Health endpoint", value: runtimeSnapshot?.healthEndpoint ?? "Loading..." },
          { label: "Web delivery", value: runtimeSnapshot?.webDelivery ?? "Loading..." },
          { label: "Preview entry", value: runtimeSnapshot?.previewIndex ?? "preview/index.html" }
        ]}
        layout="detail"
        source={source}
      />

      {core.runtime ? (
        <StatusStrip
          as="div"
          cards={[
            {
              label: "Config file",
              value: runtimeSnapshot?.configPath ?? core.runtime.config.configPath
            },
            {
              label: "Controllers path",
              value: runtimeSnapshot?.controllersPath ?? core.runtime.config.controllersPath
            },
            {
              label: "Auth modes",
              value:
                runtimeSnapshot?.authModes.join(", ") ?? core.runtime.config.authModes.join(", ")
            },
            {
              label: "Metrics endpoint",
              value: runtimeSnapshot?.metricsEndpoint ?? core.runtime.config.metricsEndpoint
            },
            {
              label: "Scheduler mode",
              value: runtimeSnapshot?.schedulerMode ?? core.runtime.config.schedulerMode
            },
            {
              label: "Telemetry",
              value:
                runtimeSnapshot?.telemetryEnabled ?? core.runtime.config.telemetryEnabled
                  ? "enabled"
                  : "disabled"
            }
          ]}
          layout="detail"
          source={source}
        />
      ) : (
        <RuntimeStatePanel
          errorMessage={core.errorMessage}
          featureTitle="bootstrap"
          loadState={core.loadState}
        />
      )}
    </div>
  );
}
