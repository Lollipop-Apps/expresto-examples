{
  "plugins": [
    {
      "name": "plugin-demo",
      "module": "./apps/server/src/plugins/plugin-demo.plugin.ts",
      "enabled": true,
      "options": {
        "relayEvent": "expresto-examples.plugin.authorize-witness",
        "witnessScope": "every matched route; lab paths are relayed to the Security page"
      }
    }
  ]
}
