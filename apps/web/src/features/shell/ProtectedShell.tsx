import { useEffect, useState } from "react";

import { formatStatusLabel, getFeatureShortCode, getUserInitials } from "../../lib/display";
import type { RuntimeSnapshot } from "../../lib/runtime-snapshot";
import type { FeatureMenuItem, SessionState } from "../../lib/session";
import { cycleTheme, readStoredTheme, themeButtonLabel, type ThemeMode } from "../../lib/theme";
import { useCoreFeatureRuntime } from "../hooks/useCoreFeatureRuntime";
import { useLiveDemoRuntime } from "../hooks/useLiveDemoRuntime";
import { FeaturePageTemplate } from "../pages/FeaturePageTemplate";
import { getFeaturePageDescriptor } from "../pages/feature-page-content";
import { resolveFeaturePage } from "../pages/page-registry";
import { PageStatePanel } from "../widgets/PageStatePanel";

type ProtectedShellProps = {
  applicationTitle: string;
  modeLabel: string;
  onLogout: () => void;
  onSelectFeature: (featureId: string) => void;
  runtimeSnapshot: RuntimeSnapshot | null;
  selectedFeature: FeatureMenuItem | null;
  session: SessionState;
};

export function ProtectedShell({
  applicationTitle,
  modeLabel,
  onLogout,
  onSelectFeature,
  runtimeSnapshot,
  selectedFeature,
  session
}: ProtectedShellProps) {
  const [isNavigationOpen, setIsNavigationOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>(readStoredTheme);
  const page = selectedFeature ? getFeaturePageDescriptor(selectedFeature) : null;
  const userInitials = getUserInitials(session.user.displayName);

  // The two data hooks below own all runtime fetching and polling. Page
  // components receive typed slices only, so the EX2 transport swap
  // (5s polling -> Socket.IO bridge) stays contained in the hooks folder.
  const liveRuntime = useLiveDemoRuntime(session.token);
  const coreRuntime = useCoreFeatureRuntime(session.token, liveRuntime.refreshSilently);

  function handleFeatureSelection(featureId: string) {
    setIsNavigationOpen(false);
    onSelectFeature(featureId);
  }

  useEffect(() => {
    setIsNavigationOpen(false);
  }, [selectedFeature?.id]);

  const Page = selectedFeature ? resolveFeaturePage(selectedFeature.id) : null;

  return (
    <main className="shell shell--app">
      <button
        aria-hidden={!isNavigationOpen}
        className={`drawer-scrim${isNavigationOpen ? " drawer-scrim--visible" : ""}`}
        onClick={() => setIsNavigationOpen(false)}
        tabIndex={isNavigationOpen ? 0 : -1}
        type="button"
      />

      <header className="app-chrome workspace-topbar">
        <div className="workspace-topbar__lead">
          <button
            aria-expanded={isNavigationOpen}
            className="secondary-button nav-toggle"
            onClick={() => setIsNavigationOpen(open => !open)}
            type="button"
          >
            {isNavigationOpen ? "Close menu" : "Open menu"}
          </button>

          <div className="app-brand app-brand--admin">
            <span className="app-brand__mark">EX</span>
            <div className="app-brand__copy">
              <span className="app-brand__title">{applicationTitle}</span>
              <span className="app-brand__subtitle">Admin workspace</span>
            </div>
          </div>
        </div>

        <div className="workspace-topbar__title">
          <span className="workspace-topbar__label">Current feature</span>
          <strong>{selectedFeature?.title ?? "Feature map pending"}</strong>
        </div>

        <div className="app-chrome__actions">
          <button
            aria-label="Switch colour theme (system, light, dark)"
            className="secondary-button theme-toggle"
            onClick={() => setThemeMode(current => cycleTheme(current))}
            title={themeButtonLabel(themeMode)}
            type="button"
          >
            {themeMode === "dark" ? "Dark" : themeMode === "light" ? "Light" : "Auto"}
          </button>

          <span
            aria-label={`Current data mode: ${modeLabel}`}
            className={`hero__eyebrow hero__eyebrow--chrome mode-badge mode-badge--${
              runtimeSnapshot?.mode === "preview" ? "preview" : "live"
            }`}
          >
            {modeLabel}
          </span>

          <div className="workspace-user-pill">
            <span className="workspace-user-pill__avatar">{userInitials || "EX"}</span>
            <span className="workspace-user-pill__name">{session.user.displayName}</span>
          </div>

          <button className="secondary-button" onClick={onLogout} type="button">
            Sign out
          </button>
        </div>
      </header>

      <section className="workspace-grid">
        <aside
          className={`panel navigation-panel navigation-panel--editorial${
            isNavigationOpen ? " navigation-panel--open" : ""
          }`}
        >
          <div className="navigation-panel__header">
            <h2>Menu</h2>
            <p>{session.features.length} resources</p>
          </div>

          {session.features.length > 0 ? (
            <nav className="feature-nav feature-nav--admin">
              {session.features.map(feature => (
                <button
                  className={`feature-nav__item${
                    feature.id === selectedFeature?.id ? " feature-nav__item--active" : ""
                  }`}
                  key={feature.id}
                  onClick={() => handleFeatureSelection(feature.id)}
                  type="button"
                >
                  <span className="feature-nav__glyph">{getFeatureShortCode(feature.title)}</span>
                  <span className="feature-nav__content">
                    <strong>{feature.title}</strong>
                    <small>
                      {feature.package} · {formatStatusLabel(feature.status)}
                    </small>
                  </span>
                </button>
              ))}
            </nav>
          ) : (
            <PageStatePanel
              body="No features are currently available in the shared navigation registry."
              title="Feature registry is empty"
              tone="loading"
            />
          )}

          <div className="navigation-panel__footer">
            <span>{session.user.username}</span>
            <span>{session.user.role}</span>
          </div>
        </aside>

        <section className="content-stack content-stack--feature">
          {selectedFeature && page && Page ? (
            <>
              <article className="panel workspace-page-header">
                <div className="workspace-page-header__content">
                  <div>
                    <span className="feature-badge">{selectedFeature.package}</span>
                    <p className="workspace-page-header__summary">{selectedFeature.detail}</p>
                  </div>

                  <div className="workspace-page-header__meta">
                    <div className="detail-card">
                      <span className="detail-card__label">Status</span>
                      <strong>{formatStatusLabel(selectedFeature.status)}</strong>
                    </div>
                    <div className="detail-card">
                      <span className="detail-card__label">Runtime mode</span>
                      <strong>{runtimeSnapshot?.mode ?? session.mode}</strong>
                    </div>
                    <div className="detail-card">
                      <span className="detail-card__label">Signed in as</span>
                      <strong>{session.user.username}</strong>
                    </div>
                  </div>
                </div>
              </article>

              <FeaturePageTemplate
                demoContent={
                  <Page
                    core={coreRuntime}
                    feature={selectedFeature}
                    live={liveRuntime}
                    runtimeSnapshot={runtimeSnapshot}
                    session={session}
                  />
                }
                feature={selectedFeature}
                page={page}
                runtimeSnapshot={runtimeSnapshot}
              />

              <article className="panel workspace-utility-panel">
                <div className="workspace-utility-grid">
                  <section className="workspace-utility-card">
                    <div className="panel__header">
                      <h2>Runtime snapshot</h2>
                      <p>Bootstrap details for the current mode.</p>
                    </div>

                    {runtimeSnapshot ? (
                      <div className="session-meta">
                        <span>Status: {runtimeSnapshot.status}</span>
                        <span>Source: {runtimeSnapshot.source}</span>
                        <span>Updated: {runtimeSnapshot.timestamp}</span>
                      </div>
                    ) : (
                      <PageStatePanel
                        body="The runtime snapshot is still loading from the current environment."
                        title="Runtime snapshot pending"
                        tone="loading"
                      />
                    )}
                  </section>

                  <section className="workspace-utility-card">
                    <div className="panel__header">
                      <h2>JWT session</h2>
                      <p>The generated token is reused for protected requests and later live demos.</p>
                    </div>

                    <textarea className="token-viewer" readOnly value={session.token} />
                  </section>
                </div>
              </article>
            </>
          ) : (
            <article className="panel">
              <div className="panel__header">
                <h2>Empty state</h2>
                <p>The workspace is running, but no feature content could be resolved.</p>
              </div>

              <PageStatePanel
                body="Check content/features/navigation.json and the feature page mapping inside the web workspace."
                title="Feature selection could not be rendered"
              />
            </article>
          )}
        </section>
      </section>
    </main>
  );
}
