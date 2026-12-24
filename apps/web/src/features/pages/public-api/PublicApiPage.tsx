import {
  apiBoundaryCards,
  countSurface,
  PUBLIC_API_PACKAGE_VERSION,
  PUBLIC_API_SURFACE_NOTE,
  publicApiGroups,
  releaseDeltasSinceFirstBeta,
  type PublicApiEntryStatus
} from "../../../../../../content/features/public-api-surface";
import type { FeaturePageProps } from "../page-types";

const STATUS_LABELS: Record<PublicApiEntryStatus, string> = {
  contract: "runtime contract",
  pending: "pending publish",
  stable: "stable",
  undocumented: "artifact-only"
};

function statusBadgeClass(status: PublicApiEntryStatus): string {
  if (status === "pending") {
    return "feature-badge feature-badge--danger";
  }

  if (status === "stable") {
    return "feature-badge";
  }

  return "feature-badge feature-badge--muted";
}

// AP8/EX6: static reference surface. Nothing here fetches, so live and
// preview render byte-identical content; the authoring snippets below the
// fold come from the shared snippet registry (real files only).
export function PublicApiPage(_props: FeaturePageProps) {
  const counts = countSurface(publicApiGroups);
  const stableTotal = counts.stable + counts.contract;

  return (
    <div className="demo-stack">
      <div className="detail-grid detail-grid--hero">
        <div className="detail-card">
          <span className="detail-card__label">Surface as of</span>
          <strong>expresto-server@{PUBLIC_API_PACKAGE_VERSION}</strong>
          <p>Pinned by apps/server/package.json; the doc was last updated 2026-12-24.</p>
        </div>
        <div className="detail-card">
          <span className="detail-card__label">Documented surface</span>
          <strong>
            {counts.stable} of {stableTotal} names stable
          </strong>
          <p>
            {stableTotal} documented names in {publicApiGroups.length} groups: {counts.contract}{" "}
            runtime contract member{counts.contract === 1 ? "" : "s"}
            {counts.undocumented > 0 ? ` and ${counts.undocumented} artifact-only type${counts.undocumented === 1 ? "" : "s"}` : ""}
            {counts.pending > 0 ? `, and ${counts.pending} name pending the next publish` : ""}{" "}
            are marked per entry.
          </p>
        </div>
        <div className="detail-card">
          <span className="detail-card__label">Content source</span>
          <strong>Static reference</strong>
          <p>
            This page never calls the runtime, so live and preview mode render the same content.
            Every entry was cross-checked against the installed artifact's export list.
          </p>
        </div>
      </div>

      <div className="inline-message">{PUBLIC_API_SURFACE_NOTE}</div>

      <div className="detail-grid">
        {publicApiGroups.map(group => (
          <div className="detail-card" key={group.title}>
            <span className="detail-card__label">
              {group.title} · {group.entries.length} entries
            </span>
            <p>{group.summary}</p>
            <ul className="bullet-list bullet-list--compact">
              {group.entries.map(entry => (
                <li key={`${group.title}-${entry.name}`}>
                  <code>{entry.name}</code>{" "}
                  <span className={statusBadgeClass(entry.status)}>{STATUS_LABELS[entry.status]}</span>{" "}
                  <span className="feature-badge feature-badge--muted">{entry.kind}</span>
                  {entry.note ? <small> · {entry.note}</small> : null}
                </li>
              ))}
            </ul>
            <span className="source-chip">docs/public-api.md · {group.docSection}</span>
          </div>
        ))}
      </div>

      <div className="panel__header">
        <h3>What changed since 1.0.0-beta</h3>
        <p>
          Release-notes view backed by the framework's releases.md. The first public prerelease
          carried the v1 core without plugins, clustering, or the Socket.IO accessor; everything
          below landed on top of it.
        </p>
      </div>

      <table className="demo-table">
        <thead>
          <tr>
            <th>version</th>
            <th>delta</th>
          </tr>
        </thead>
        <tbody>
          {releaseDeltasSinceFirstBeta.map(delta => (
            <tr key={`${delta.version}-${delta.text.slice(0, 24)}`}>
              <td>{delta.version}</td>
              <td>{delta.text}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="highlight-grid">
        {apiBoundaryCards.map(card => (
          <div className="highlight-card" key={card.label}>
            <strong>{card.label}.</strong> {card.note}
          </div>
        ))}
      </div>
    </div>
  );
}
