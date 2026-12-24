import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { RuntimeDataLoadState } from "../../lib/data-state";
import {
  isPreviewMode,
  loadLiveDemoRuntime,
  type LiveDemoRuntime,
  type SchedulerReliabilityFeedEntry
} from "../../lib/live-demo-runtime";
import {
  connectLiveDemoSocket,
  disconnectLiveDemoSocket,
  getLiveDemoSocketStatus,
  getLiveDemoSocketStatusDetail,
  subscribeLiveDemoSocketMessages,
  subscribeLiveDemoSocketStatus,
  type LiveDemoSocketStatus,
  type LiveSocketMessage
} from "../../lib/live-demo-socket";

export type LiveDemoRuntimeState = {
  errorMessage: string;
  loadState: RuntimeDataLoadState;
  refreshSilently: () => Promise<void>;
  runtime: LiveDemoRuntime | null;
};

type SchedulerTickEntry = LiveDemoRuntime["scheduler"]["recentTicks"][number];
type TransportMessageEntry = LiveDemoRuntime["transport"]["messages"][number];

const LIVE_POLLING_INTERVAL_MS = 5000;
const TRANSPORT_LABEL_POLLING = "polling";
const TRANSPORT_LABEL_WEBSOCKET = "websocket";
const MAX_RECENT_TICKS = 6;
const MAX_TRANSPORT_MESSAGES = 8;
const MAX_RELIABILITY_ENTRIES = 30;
// N1: the auto-reconnect lands after the rate-limit window plus a margin,
// so the fresh handshake never hits the still-open window.
const RECONNECT_DAMPING_MARGIN_MS = 2000;

function tickKey(entry: SchedulerTickEntry): string {
  return `tick-${entry.isoTime}`;
}

function messageKey(entry: TransportMessageEntry): string {
  return `message-${entry.kind}-${entry.recordedAt}-${entry.summary}`;
}

function mergeDescending<T extends { recordedAt: string }>(
  primary: T[],
  secondary: T[],
  keyOf: (entry: T) => string,
  maxEntries: number
): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];

  for (const entry of [...primary, ...secondary]) {
    const key = keyOf(entry);

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    merged.push(entry);
  }

  return merged
    .sort((left, right) => right.recordedAt.localeCompare(left.recordedAt))
    .slice(0, maxEntries);
}

export function useLiveDemoRuntime(token: string): LiveDemoRuntimeState {
  const [runtime, setRuntime] = useState<LiveDemoRuntime | null>(null);
  const [loadState, setLoadState] = useState<RuntimeDataLoadState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [socketStatus, setSocketStatus] = useState<LiveDemoSocketStatus>(getLiveDemoSocketStatus());
  const [socketDetail, setSocketDetail] = useState(getLiveDemoSocketStatusDetail());
  const [socketTicks, setSocketTicks] = useState<SchedulerTickEntry[]>([]);
  const [socketMessages, setSocketMessages] = useState<TransportMessageEntry[]>([]);
  const [socketReliability, setSocketReliability] = useState<SchedulerReliabilityFeedEntry[]>([]);

  // Latest live windowMs without re-running the socket effect on every poll:
  // the reconnect damping must follow the configured rate-limit window.
  const runtimeRef = useRef<LiveDemoRuntime | null>(null);

  runtimeRef.current = runtime;

  // Transport seam (EX2): this effect owns the polling fallback. The 5s loop
  // keeps the snapshot (metrics, scheduler configuration, backend feed) fresh
  // and stays active even when the socket is open, so every entry can be
  // labelled with the transport it actually arrived on.
  useEffect(() => {
    let cancelled = false;

    async function refreshLiveRuntime(isInitialLoad: boolean) {
      if (isInitialLoad) {
        setLoadState("loading");
      }

      setErrorMessage("");

      try {
        const nextRuntime = await loadLiveDemoRuntime();

        if (cancelled) {
          return;
        }

        setRuntime(nextRuntime);
        setLoadState("ready");
      } catch (error) {
        if (cancelled) {
          return;
        }

        const message =
          error instanceof Error ? error.message : "The live demo runtime data could not be loaded.";
        setRuntime(null);
        setErrorMessage(message);
        setLoadState("error");
      }
    }

    void refreshLiveRuntime(true);

    const intervalId = window.setInterval(() => {
      void refreshLiveRuntime(false);
    }, LIVE_POLLING_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [token]);

  // Socket bridge seam (F10): the live Socket.IO connection is opened here
  // and nowhere else. It starts once the server advertises an attached
  // bridge and it reconnects automatically after a new login or token change.
  const bridgeRequested = !isPreviewMode() && runtime?.websocket.bridgeAttached === true;

  useEffect(() => {
    if (!bridgeRequested) {
      return;
    }

    setSocketTicks([]);
    setSocketMessages([]);
    setSocketReliability([]);

    const unsubscribeStatus = subscribeLiveDemoSocketStatus((nextStatus, detail) => {
      setSocketStatus(nextStatus);
      setSocketDetail(detail);
    });

    const unsubscribeMessages = subscribeLiveDemoSocketMessages((message: LiveSocketMessage) => {
      if (message.kind === "reliability") {
        // Feed entries carry a server-assigned id, so the polling snapshot
        // and the socket relay deduplicate cleanly when both transports run.
        setSocketReliability(current => {
          if (current.some(entry => entry.id === message.entryId)) {
            return current;
          }

          return [
            {
              detail: message.detail,
              event: message.event as SchedulerReliabilityFeedEntry["event"],
              id: message.entryId,
              summary: message.summary,
              ts: message.ts
            },
            ...current
          ].slice(0, MAX_RELIABILITY_ENTRIES);
        });

        return;
      }

      if (message.kind === "clock-tick") {
        setSocketTicks(current =>
          mergeDescending(
            [{
              isoTime: message.isoTime,
              recordedAt: message.recordedAt,
              source: TRANSPORT_LABEL_WEBSOCKET,
              timeLabel: message.timeLabel
            }],
            current,
            tickKey,
            MAX_RECENT_TICKS
          )
        );

        return;
      }

      setSocketMessages(current =>
        mergeDescending(
          [{
            kind: message.kind,
            recordedAt: message.recordedAt,
            source: TRANSPORT_LABEL_WEBSOCKET,
            summary: message.summary
          }],
          current,
          messageKey,
          MAX_TRANSPORT_MESSAGES
        )
      );
    });

    connectLiveDemoSocket(
      token,
      (runtimeRef.current?.websocket?.rateLimit?.windowMs ?? 15000) + RECONNECT_DAMPING_MARGIN_MS
    );

    return () => {
      unsubscribeStatus();
      unsubscribeMessages();
      disconnectLiveDemoSocket();
    };
  }, [bridgeRequested, token]);

  const mergedRuntime = useMemo(() => {
    if (!runtime) {
      return null;
    }

    if (isPreviewMode()) {
      return runtime;
    }

    const polledTicks = runtime.scheduler.recentTicks.map(entry => ({
      ...entry,
      source: TRANSPORT_LABEL_POLLING
    }));
    const polledMessages = runtime.transport.messages.map(entry => ({
      ...entry,
      source: TRANSPORT_LABEL_POLLING
    }));

    const recentTicks = mergeDescending(socketTicks, polledTicks, tickKey, MAX_RECENT_TICKS);
    const transportMessages = mergeDescending(
      socketMessages,
      polledMessages,
      messageKey,
      MAX_TRANSPORT_MESSAGES
    );

    const socketOpen = socketStatus === "open";

    // Reliability feed: socket-relayed entries lead, polled entries fill in
    // behind them; the shared server-assigned id deduplicates both transports.
    const polledReliability = runtime.schedulerDemo.feed;
    const seenIds = new Set<number>();
    const reliabilityFeed: SchedulerReliabilityFeedEntry[] = [];

    for (const entry of [...socketReliability, ...polledReliability]) {
      if (seenIds.has(entry.id)) {
        continue;
      }

      seenIds.add(entry.id);
      reliabilityFeed.push(entry);
    }

    reliabilityFeed.sort((left, right) => right.ts.localeCompare(left.ts));

    return {
      ...runtime,
      scheduler: {
        ...runtime.scheduler,
        latestTick: recentTicks[0]?.timeLabel ?? runtime.scheduler.latestTick,
        recentTicks
      },
      schedulerDemo: {
        ...runtime.schedulerDemo,
        feed: reliabilityFeed.slice(0, MAX_RELIABILITY_ENTRIES)
      },
      transport: {
        ...runtime.transport,
        messages: transportMessages,
        note: socketOpen
          ? "Entries arrive over the JWT-protected Socket.IO bridge; the polling snapshot stays active as a fallback and both transports are labelled per entry."
          : `Socket not open (${socketStatus}). The feed keeps running on the polling fallback.`,
        status: socketOpen
          ? "Live via Socket.IO bridge"
          : `Polling fallback · socket ${socketStatus}`
      },
      websocket: {
        ...runtime.websocket,
        note:
          socketStatus === "open"
            ? `${socketDetail} Relayed messages appear in the feed with the transport label "${TRANSPORT_LABEL_WEBSOCKET}".`
            : socketDetail,
        status: socketStatus
      }
    };
  }, [runtime, socketDetail, socketMessages, socketReliability, socketStatus, socketTicks]);

  const refreshSilently = useCallback(async () => {
    try {
      const nextRuntime = await loadLiveDemoRuntime();
      setRuntime(nextRuntime);
      setLoadState("ready");
    } catch {
      // Keep the last known live state when this follow-up refresh fails.
    }
  }, []);

  return { errorMessage, loadState, refreshSilently, runtime: mergedRuntime };
}
