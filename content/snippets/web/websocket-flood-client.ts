export function sendLiveDemoFlood(messageCount: number): number {
  if (isPreviewMode()) {
    simulatePreviewFlood(messageCount);

    return messageCount;
  }

  if (!socket || status !== "open") {
    throw new Error("The live socket is not open yet. Wait for the connection and retry.");
  }

  for (let index = 1; index <= messageCount; index += 1) {
    socket.emit(LIVE_DEMO_FLOOD_EVENT, { seq: index });
  }
