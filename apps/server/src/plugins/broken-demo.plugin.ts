import type { ExprestoPlugin } from "expresto-server";

import { recordPluginDemoTrace } from "./plugin-demo-internals.js";

// Deliberately broken plugin used only by the rollback scenario (EXPSTO-EXP).
//
// It registers a real service first and then throws, so the scenario can
// prove the documented rollback contract: the failed plugin's own partial
// registrations are rolled back too, the previously loaded plugin's cleanup
// runs in reverse order, and startup aborts without half state. It is never
// part of the demo runtime's plugin list - only of the scenario config.

const brokenDemoPlugin: ExprestoPlugin = async ctx => {
  recordPluginDemoTrace(
    ctx.name,
    "setup",
    "registering a service and then throwing on purpose (rollback scenario)"
  );

  ctx.registerService("brokenDemoService", {
    shutdown: async () => {
      recordPluginDemoTrace(
        ctx.name,
        "service-shutdown",
        "broken demo service was shut down while rolling back its own failed setup"
      );
    }
  });

  throw new Error("broken demo plugin refuses to load (intentional rollback scenario failure)");
};

export default brokenDemoPlugin;
