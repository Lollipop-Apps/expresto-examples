{
  "port": 3100,
  "host": "127.0.0.1",
  "contextRoot": "/api",
  "controllersPath": "./apps/server/dist/controllers",
  "log": {
    "level": "info",
    "application": "./logs/application.log",
    "access": "./logs/access.log"
  },
  "cors": {
    "enabled": true,
    "options": {
      "origin": true,
      "credentials": true
    }
