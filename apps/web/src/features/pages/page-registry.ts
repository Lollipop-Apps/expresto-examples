import type { ComponentType } from "react";

import { AsyncTutorialPage } from "./async-tutorial/AsyncTutorialPage";
import { BootstrapPage } from "./bootstrap/BootstrapPage";
import { ControllersPage } from "./controllers/ControllersPage";
import { EventSystemPage } from "./event-system/EventSystemPage";
import { GenericFeaturePage } from "./generic/GenericFeaturePage";
import { LifecycleHooksPage } from "./lifecycle-hooks/LifecycleHooksPage";
import { MetricsPage } from "./metrics/MetricsPage";
import { OverviewPage } from "./overview/OverviewPage";
import type { FeaturePageProps } from "./page-types";
import { PluginSystemPage } from "./plugin-system/PluginSystemPage";
import { PublicApiPage } from "./public-api/PublicApiPage";
import { SchedulerPage } from "./scheduler/SchedulerPage";
import { SecurityPage } from "./security/SecurityPage";
import { ServiceRegistryPage } from "./service-registry/ServiceRegistryPage";
import { WebSocketPage } from "./websocket/WebSocketPage";

export type FeaturePageComponent = ComponentType<FeaturePageProps>;

const featurePages: Record<string, FeaturePageComponent> = {
  "async-tutorial": AsyncTutorialPage,
  bootstrap: BootstrapPage,
  controllers: ControllersPage,
  "event-system": EventSystemPage,
  "lifecycle-hooks": LifecycleHooksPage,
  metrics: MetricsPage,
  overview: OverviewPage,
  "public-api": PublicApiPage,
  "plugin-system": PluginSystemPage,
  scheduler: SchedulerPage,
  security: SecurityPage,
  "service-registry": ServiceRegistryPage,
  websocket: WebSocketPage
};

export function resolveFeaturePage(featureId: string): FeaturePageComponent {
  return featurePages[featureId] ?? GenericFeaturePage;
}
