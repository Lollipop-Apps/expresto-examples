import { useSchedulerDemoRuntime } from "../../hooks/useSchedulerDemoRuntime";
import { mergeSchedulerDemoSection } from "../../../lib/scheduler-demo-runtime";
import { EventFeed } from "../../widgets/EventFeed";
import { RuntimeStatePanel } from "../../widgets/RuntimeStatePanel";
import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource, SimulatedChip, SourceChip } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

export function SchedulerPage({ live, runtimeSnapshot, session }: FeaturePageProps) {
  const demo = useSchedulerDemoRuntime(session.token);

  if (!live.runtime) {
    return (
      <RuntimeStatePanel
        errorMessage={live.errorMessage}
        featureTitle="scheduler"
        loadState={live.loadState}
      />
    );
  }

  const scheduler = live.runtime.scheduler;
  const schedulerDemo = mergeSchedulerDemoSection(live.runtime.schedulerDemo);
  const flaky = schedulerDemo.jobs.flaky;
  const slow = schedulerDemo.jobs.slow;
  const context = schedulerDemo.jobs.context;
  const contextDemo = schedulerDemo.contextDemo;
  const source = resolveDataSource(runtimeSnapshot);

  return (
    <div className="demo-stack">
      <StatusStrip
        cards={[
          {
            label: "Demo interval",
            note: "The running scheduler job emits one visible clock-tick event every ten seconds.",
            value: scheduler.intervalLabel
          },
          {
            label: "flakyDemo armed mode",
            note: "Arm the next run below; the framework scheduler then drives timeout, retry, and exponential backoff on its own.",
            value: schedulerDemo.jobs.flaky.armed
          },
          {
            label: "Reliability counters",
            note: "timeout / retry / error(exhausted) / skipped / status.changed events recorded since startup.",
            value: `${schedulerDemo.counters.timeouts} · ${schedulerDemo.counters.retries} · ${schedulerDemo.counters.errors} · ${schedulerDemo.counters.skipped} · ${schedulerDemo.counters.statusChanged}`
          },
          {
            label: "Latest live tick",
            note: "The scheduler page now reads the current backend tick instead of a prepared preview-only value.",
            value: scheduler.latestTick
          }
        ]}
        source={source}
      />

      <div className="detail-grid">
        <div className="detail-card">
          <span className="detail-card__label">flakyDemo (timeout + retry + backoff)</span>
          <strong>
            cron {flaky.cron} · timeout {flaky.timeoutMs}ms · retry {flaky.retry}
          </strong>
          <p>
            backoff {"{"} mode: {flaky.backoff.mode}, baseMs: {flaky.backoff.baseMs}, maxMs:{" "}
            {flaky.backoff.maxMs} {"}"} — one run performs at most 1 + {flaky.retry} attempts. The
            armed mode applies to every attempt of the next run, then disarms itself.
          </p>
        </div>
        <div className="detail-card">
          <span className="detail-card__label">slowDemo (reentrancy guard)</span>
          <strong>cron {slow.cron} · armed: {slow.armed ? "slow (9s)" : "fast"}</strong>
          <p>
            Arming makes the next run take 9 seconds. The cron keeps firing every two seconds;
            every trigger that lands while the job is still running hits the per-job reentrancy
            guard and emits job.skipped with reason "running".
          </p>
        </div>
        <div className="detail-card">
          <span className="detail-card__label">contextDemo (job context)</span>
          <strong>cron {context.cron} · emissions {contextDemo.emissions}</strong>
          <p>
            One job, all three HookContext facets: it logs through ctx.logger, reads ctx.config,
            and emits its findings over ctx.eventBus. The facet cards below show the evidence.
          </p>
        </div>
      </div>

      <div className="demo-button-row">
        <button
          className="secondary-button"
          disabled={demo.pendingAction !== null}
          onClick={() => demo.armFlaky("fail")}
          type="button"
        >
          {demo.pendingAction === "arm:fail" ? "Arming..." : "Arm next run: fail (retry + backoff)"}
        </button>
        <button
          className="secondary-button"
          disabled={demo.pendingAction !== null}
          onClick={() => demo.armFlaky("timeout")}
          type="button"
        >
          {demo.pendingAction === "arm:timeout"
            ? "Arming..."
            : "Arm next run: timeout (hang past 2000ms)"}
        </button>
        <button
          className="secondary-button"
          disabled={demo.pendingAction !== null}
          onClick={() => demo.armFlaky("succeed")}
          type="button"
        >
          Disarm flakyDemo
        </button>
        <button
          className="secondary-button"
          disabled={demo.pendingAction !== null}
          onClick={() => demo.armSlow(true)}
          type="button"
        >
          {demo.pendingAction === "arm:slow" ? "Arming..." : "Trigger collision: slow next run (9s)"}
        </button>
      </div>

      {demo.actionNote ? (
        <div className="inline-message">
          {demo.actionNote.startsWith("Preview simulation") ? <SimulatedChip /> : null}{" "}
          {demo.actionNote}
        </div>
      ) : null}

      <EventFeed
        cap={18}
        emptyBody="Arm a job or wait for a cron cycle; every scheduler job event and every services.status.changed lands here with its timestamp and payload core."
        emptyTitle="No reliability events recorded yet"
        entries={schedulerDemo.feed.map(entry => ({
          detail: entry.detail,
          key: `reliability-${entry.id}`,
          time: entry.ts,
          title: entry.summary
        }))}
        source={source}
      />

      <SourceChip source={source} />
      <div className="detail-grid">
        <div className="detail-card">
          <span className="detail-card__label">Facet ctx.logger (ops log probe)</span>
          <strong>{demo.logLines.length > 0 ? `${demo.logLines.length} job lines` : "no lines yet"}</strong>
          <p>
            GET /api/__logs/application?lines=60 (JWT) tailed live from this page; only lines
            written by the contextDemo job through ctx.logger are shown.
          </p>
          {demo.logError ? <p className="pipeline-trace__error">{demo.logError}</p> : null}
          <ul className="bullet-list bullet-list--compact">
            {demo.logLines.slice(0, 3).map(line => (
              <li key={`${line.ts}-${line.message.slice(0, 40)}`}>
                {line.ts ? `${line.ts.slice(11, 23)} ` : ""}
                {line.level}: {line.message.slice(0, 120)}
              </li>
            ))}
            {demo.logLines.length === 0 && !demo.logError ? (
              <li>Waiting for the next contextDemo cycle (every 10 seconds).</li>
            ) : null}
          </ul>
        </div>
        <div className="detail-card">
          <span className="detail-card__label">Facet ctx.config (read inside the job)</span>
          <strong>{contextDemo.lastEmission ? `contextRoot ${contextDemo.lastEmission.facets.contextRoot}` : "no emission yet"}</strong>
          <p>
            The job reads these values from ctx.config during its run and ships them inside its
            emission, so the page shows what the job actually saw, not a prepared mock.
          </p>
          {contextDemo.lastEmission ? (
            <ul className="bullet-list bullet-list--compact">
              <li>port: {String(contextDemo.lastEmission.facets.port)}</li>
              <li>log.level: {contextDemo.lastEmission.facets.logLevel}</li>
              <li>scheduler.mode: {contextDemo.lastEmission.facets.schedulerMode}</li>
              <li>scheduler jobs configured: {contextDemo.lastEmission.facets.schedulerJobs}</li>
            </ul>
          ) : null}
        </div>
        <div className="detail-card">
          <span className="detail-card__label">Facet ctx.eventBus (emission received)</span>
          <strong>
            {contextDemo.lastEmission
              ? `${contextDemo.emissions} emissions, last ${contextDemo.lastEmission.ts.slice(11, 23)}`
              : "no emission received"}
          </strong>
          <p>
            The emission crosses the runtime EventBus into the demo listener; seeing it here is
            the visible proof that ctx.eventBus works from inside a scheduled job.
          </p>
          {contextDemo.lastEmission ? (
            <ul className="bullet-list bullet-list--compact">
              <li>{contextDemo.lastEmission.logMessage.slice(0, 140)}</li>
            </ul>
          ) : null}
        </div>
      </div>

      <div className="panel__header">
        <h3>Clock tick feed</h3>
        <p>The original clock-tick stream keeps running as the transport-labelled baseline.</p>
      </div>

      <EventFeed
        entries={scheduler.recentTicks.map(tick => ({
          detail: `Source: ${tick.source}`,
          key: `${tick.isoTime}-${tick.recordedAt}`,
          time: tick.recordedAt,
          title: tick.timeLabel
        }))}
        source={source}
      />
    </div>
  );
}
