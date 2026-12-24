import type { CoreFeatureRuntimeState } from "../hooks/useCoreFeatureRuntime";
import type { LiveDemoRuntimeState } from "../hooks/useLiveDemoRuntime";
import type { RuntimeSnapshot } from "../../lib/runtime-snapshot";
import type { FeatureMenuItem, SessionState } from "../../lib/session";

export type FeaturePageProps = {
  core: CoreFeatureRuntimeState;
  feature: FeatureMenuItem;
  live: LiveDemoRuntimeState;
  runtimeSnapshot: RuntimeSnapshot | null;
  session: SessionState;
};
