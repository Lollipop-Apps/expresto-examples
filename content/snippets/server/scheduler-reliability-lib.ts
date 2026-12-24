// apps/server/src/lib/scheduler-demo.ts - reliability event log core.
// One listener set per framework event kind records timestamped entries;
// record() keeps the capped feed, a dedicated status log, and pushes every
// entry through the Socket.IO bridge relay (best effort - the polling
// snapshot stays authoritative, see the rate-limit disconnect race).
export function armFlakyDemo(mode: FlakyDemoMode): FlakyDemoMode {
  flakyArmedMode = mode;
  // Budget the arm to exactly one full run: 1 first attempt + retry retries.
  flakyAttemptBudget = mode === "succeed" ? 0 : 1 + (runtimeConfig?.scheduler?.jobs?.flakyDemo?.retry ?? 0);

  if (mode === "succeed") {
    flakyArmedMode = "succeed";
  }

  return flakyArmedMode;
}

export function armSlowDemo(armed: boolean): boolean {
  slowArmed = armed;

  return slowArmed;
}

function record(entry: Omit<ReliabilityFeedEntry, "id">): void {
  const recorded: ReliabilityFeedEntry = { ...entry, id: nextEntryId++ };

  feed.unshift(recorded);
  feed.splice(MAX_FEED_ENTRIES);

  // Status-machine entries additionally keep their own capped history so
  // the registry page log survives the 2s scheduler cycle noise.
  if (recorded.event === "services.status.changed") {
    statusFeed.unshift(recorded);
    statusFeed.splice(MAX_STATUS_FEED_ENTRIES);
  }

  // Push the same entry over the Socket.IO bridge (best effort like every
  // relay frame; the polling snapshot keeps the authoritative feed).
  void runtimeEventBus?.emit(RELIABILITY_RELAY_EVENT, createEventPayload(SCHEDULER_DEMO_SOURCE, recorded));
}
