{
  "websocket": {
    "enabled": true,
    "path": "/socket.io",
    "rateLimit": {
      "enabled": true,
      "windowMs": 15000,
      "maxMessagesPerSocket": 20,
      "maxConnectionsPerIp": 10,
      "action": "disconnect"
    }
  }
}
