import type { FeaturePageProps } from "../page-types";

export function AsyncTutorialPage(_props: FeaturePageProps) {
  return (
    <div className="demo-stack">
      <p className="endpoint-card__summary">
        The proof routes listed above run on this very server and are public: call
        /api/demo/handler-styles/await and /api/demo/handler-styles/reject directly and
        compare the 200 envelope with the structured 500. The walkthrough below pairs each
        async trap with the expresto behavior that defuses it.
      </p>
    </div>
  );
}
