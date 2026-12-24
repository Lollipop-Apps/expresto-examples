import type { RuntimeDataLoadState } from "../../lib/data-state";
import { PageStatePanel } from "./PageStatePanel";

type RuntimeStatePanelProps = {
  errorMessage: string;
  featureTitle: string;
  loadState: RuntimeDataLoadState;
};

export function RuntimeStatePanel({
  errorMessage,
  featureTitle,
  loadState
}: RuntimeStatePanelProps) {
  if (loadState === "loading") {
    return (
      <PageStatePanel
        body={`The ${featureTitle} runtime data is loading from the current environment.`}
        title="Runtime data pending"
        tone="loading"
      />
    );
  }

  if (loadState === "error") {
    return (
      <PageStatePanel
        body={`${errorMessage || `The ${featureTitle} runtime data could not be loaded.`} Next step: pick another page and come back, or re-run the smoke suite (npm run smoke) to check the server.`}
        title="Runtime data unavailable"
        tone="error"
      />
    );
  }

  return null;
}
