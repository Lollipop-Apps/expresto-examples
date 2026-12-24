import type { ReactNode } from "react";

import { SourceChip, type DataSource } from "./source-chip";

export type StatusStripCard = {
  label: string;
  note?: ReactNode;
  value: ReactNode;
};

type StatusStripProps = {
  as?: "article" | "div";
  cards: StatusStripCard[];
  layout?: "auth-flow" | "detail";
  source?: DataSource;
};

export function StatusStrip({ as = "article", cards, layout = "auth-flow", source }: StatusStripProps) {
  const gridClass = layout === "detail" ? "detail-grid" : "auth-flow-grid";

  return (
    <>
      {source ? <SourceChip source={source} /> : null}
      <div className={gridClass}>
        {cards.map(card => {
          const CardElement = as;

          return (
            <CardElement className="detail-card" key={card.label}>
              <span className="detail-card__label">{card.label}</span>
              <strong>{card.value}</strong>
              {card.note !== undefined ? <p>{card.note}</p> : null}
            </CardElement>
          );
        })}
      </div>
    </>
  );
}
