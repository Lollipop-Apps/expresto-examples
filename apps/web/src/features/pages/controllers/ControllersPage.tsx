import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

export function ControllersPage({ core, runtimeSnapshot }: FeaturePageProps) {
  if (!core.runtime) {
    return (
      <RuntimeStatePanel
        errorMessage={core.errorMessage}
        featureTitle="controllers"
        loadState={core.loadState}
      />
    );
  }

  const routes = core.runtime.controllers;
  const source = resolveDataSource(runtimeSnapshot);

  return (
    <div className="demo-stack">
      <StatusStrip
        cards={[
          {
            label: "Routes",
            note: "The route catalog is loaded from the current runtime.",
            value: routes.length
          },
          {
            label: "Controller files",
            note: "Health, auth, and demo controllers now form one visible routing story.",
            value: new Set(routes.map(route => route.controller)).size
          },
          {
            label: "Security modes",
            note: "Public, Basic, and JWT handlers are shown together.",
            value: Array.from(new Set(routes.map(route => route.security))).join(", ")
          }
        ]}
        source={source}
      />

      <div className="endpoint-list">
        {routes.map(route => (
          <article className="endpoint-card" key={`${route.method}-${route.path}`}>
            <span className="endpoint-card__method">{route.method}</span>
            <strong>{route.path}</strong>
            <span>{route.security}</span>
            <span>{route.controller}</span>
            <p className="endpoint-card__summary">{route.summary}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
