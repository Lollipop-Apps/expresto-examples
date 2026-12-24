import type { ReactNode } from "react";

import { PageStatePanel } from "./PageStatePanel";
import { SourceChip, type DataSource } from "./source-chip";

export type EventFeedEntry = {
  detail?: ReactNode;
  key: string;
  time: string;
  title: string;
  // Per-entry transport label (Giovanni EX2 pre-acceptance): makes visible
  // which path delivered this entry, e.g. "websocket" vs "backend listener".
  transport?: string;
};

type EventFeedProps = {
  cap?: number;
  emptyBody?: string;
  emptyTitle?: string;
  entries: EventFeedEntry[];
  source?: DataSource;
};

export function EventFeed({ cap, emptyBody, emptyTitle, entries, source }: EventFeedProps) {
  const visibleEntries = cap === undefined ? entries : entries.slice(0, cap);
  const chip = source ? <SourceChip source={source} /> : null;

  if (visibleEntries.length === 0 && emptyTitle !== undefined && emptyBody !== undefined) {
    return (
      <>
        {chip}
        <PageStatePanel body={emptyBody} title={emptyTitle} />
      </>
    );
  }

  return (
    <>
      {chip}
      <div className="preview-feed-list" role="log" aria-live="polite" aria-label="Live feed">
        {visibleEntries.map(entry => (
          <div className="preview-feed-item" key={entry.key}>
            <strong>{entry.title}</strong>
            <span className="preview-feed-item__meta">{entry.time}</span>
            {entry.transport ? <span className="feed-transport-chip">{entry.transport}</span> : null}
            {entry.detail !== undefined ? <span>{entry.detail}</span> : null}
          </div>
        ))}
      </div>
    </>
  );
}
