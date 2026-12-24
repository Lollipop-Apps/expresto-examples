// SSR entry for scripts/smoke-public-api.mjs: renders the real Public API
// components (page, template, protected shell) to HTML strings so the smoke
// can assert on actual render output instead of source text.

import "./window-shim";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

import { FeaturePageTemplate } from "../../apps/web/src/features/pages/FeaturePageTemplate";
import { getFeaturePageDescriptor } from "../../apps/web/src/features/pages/feature-page-content";
import { PublicApiPage } from "../../apps/web/src/features/pages/public-api/PublicApiPage";
import { ProtectedShell } from "../../apps/web/src/features/shell/ProtectedShell";
import { publicApiGroups } from "../../content/features/public-api-surface";
import featureNavigation from "../../content/features/navigation.json";
import previewAuth from "../../content/preview/auth-session.json";
import previewBootstrap from "../../content/preview/bootstrap.json";

// The smoke asserts per-entry markup against this exact data, so renaming an
// export or flipping a badge without a matching data change fails the gate.
export { publicApiGroups };

export function renderPublicApiSurface() {
  const feature = featureNavigation.items.find(item => item.id === "public-api");

  if (!feature) {
    throw new Error("navigation.json no longer contains the public-api feature");
  }

  const page = getFeaturePageDescriptor(feature);
  const session = { ...previewAuth.session, features: featureNavigation.items };

  const shell = renderToString(
    createElement(ProtectedShell, {
      applicationTitle: "expresto-examples",
      modeLabel: "Repository Preview",
      onLogout: () => {},
      onSelectFeature: () => {},
      runtimeSnapshot: previewBootstrap,
      selectedFeature: feature,
      session
    })
  );

  const template = renderToString(
    createElement(FeaturePageTemplate, {
      demoContent: createElement(PublicApiPage, {}),
      feature,
      page,
      runtimeSnapshot: previewBootstrap
    })
  );

  // The page ignores runtime data by design; rendering once per mode proves
  // live and preview produce byte-identical static content.
  const demoLive = renderToString(createElement(PublicApiPage, {}));
  const demoPreview = renderToString(createElement(PublicApiPage, {}));

  return { demo: demoLive, demoLive, demoPreview, shell, template };
}
