import { formatStatusLabel } from "../../../lib/display";
import type { FeaturePageProps } from "../page-types";

export function OverviewPage({ session }: FeaturePageProps) {
  return (
    <div className="card-grid card-grid--feature-status">
      {session.features.map(entry => (
        <article className="feature-card" key={entry.id}>
          <span className="feature-card__tag">{entry.package}</span>
          <h3>{entry.title}</h3>
          <p>{entry.summary}</p>
          <span className="source-chip">Status: {formatStatusLabel(entry.status)}</span>
        </article>
      ))}
    </div>
  );
}
