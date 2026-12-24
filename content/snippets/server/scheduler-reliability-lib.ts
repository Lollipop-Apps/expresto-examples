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

export function getFlakyDemoArmedMode(): FlakyDemoMode {
  return flakyArmedMode;
}

export function getSlowDemoArmedState(): boolean {
  return slowArmed;
}

// Shared read access to the live event log (scheduler page shows the full
// feed, the registry page reads the dedicated status log).
export function getReliabilityFeed(): ReliabilityFeedEntry[] {
  return feed.map(entry => ({ ...entry }));
}
