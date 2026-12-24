// Excerpt of apps/server/src/lib/live-demo-socket-bridge.ts: the documented
// handshake token precedence (websocket.md) evaluated against the real
// handshake of each connected socket, so the UI can show which source the
// shared server actually saw.
export function resolveHandshakeTokenSource(
  handshake: BridgeSocketHandshake | undefined
): WebSocketTokenSource {
  if (!handshake) {
    return "unknown";
  }

  if (typeof handshake.auth?.token === "string" && handshake.auth.token.length > 0) {
    return "auth.token";
  }

  if (typeof handshake.query?.token === "string" && handshake.query.token.length > 0) {
    return "query.token";
  }

  const header = handshake.headers?.authorization;

  if (typeof header === "string" && /^Bearer\s+\S/i.test(header)) {
    return "authorization-header";
  }

  return "unknown";
}
