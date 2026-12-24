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
