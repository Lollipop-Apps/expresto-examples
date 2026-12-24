// Shared EventBus event names for the live demos. The scheduler job, the
// polling feed, and the Socket.IO bridge all import these constants so the
// producer and the relayers can never drift apart.

export const EVENT_SYSTEM_DEMO_EVENT_NAME = "expresto-examples.demo.event-system.message";
export const SCHEDULER_TICK_EVENT = "expresto-examples.demo.scheduler.clock-tick";

// Socket.IO event names on the shared server (client-facing contract).
export const LIVE_SOCKET_CLOCK_TICK_EVENT = "expresto-examples.live.clock-tick";
export const LIVE_SOCKET_EVENT_BUS_EVENT = "expresto-examples.live.eventbus-message";
export const LIVE_SOCKET_RATE_LIMITED_EVENT = "expresto-examples.live.rate-limited";

// Custom client->server event used by the WebSocket rate-limit flood demo.
// Every inbound non-reserved message counts against websocket.rateLimit, so
// a burst on this event is the documented way to cross the message limit.
export const LIVE_DEMO_FLOOD_EVENT = "expresto-examples.demo.flood";

// Emitted by the contextDemo job through ctx.eventBus (criterion: every
// HookContext facet visible). The scheduler-demo lib captures the emitted
// config facets from this event; the message-board flow reuses the same
// eventBus relay so the emission also lands in the transport feed.
export const CONTEXT_DEMO_EVENT = "expresto-examples.demo.scheduler.context";

// Server-internal relay event: the scheduler-demo lib emits every recorded
// reliability feed entry on this name, and the Socket.IO bridge forwards it
// to connected clients exactly like the clock-tick and EventBus relays.
export const RELIABILITY_RELAY_EVENT = "expresto-examples.demo.reliability-entry";
export const LIVE_SOCKET_RELIABILITY_EVENT = "expresto-examples.live.reliability";
