import { PageStatePanel } from "../../widgets/PageStatePanel";
import type { FeaturePageProps } from "../page-types";

export function PublicApiPage(_props: FeaturePageProps) {
  return (
    <PageStatePanel
      body="The public API reference remains planned. The current pages already reuse real runtime code and shared snippets as the foundation."
      title="Public API page is planned"
    />
  );
}
