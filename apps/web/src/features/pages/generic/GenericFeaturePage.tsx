import { PageStatePanel } from "../../widgets/PageStatePanel";
import type { FeaturePageProps } from "../page-types";

export function GenericFeaturePage({ feature }: FeaturePageProps) {
  return (
    <PageStatePanel
      body={`${feature.title} already has a dedicated page and documentation structure. The deeper runtime demo is scheduled for ${feature.package}.`}
      title="Feature surface prepared"
    />
  );
}
