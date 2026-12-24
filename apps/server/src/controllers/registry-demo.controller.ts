import type { ExtRequest, ExtResponse } from "expresto-server";

import {
  getRegistryDemoSnapshot,
  runRegistryShutdownSimulation,
  runRegistryStartupAction
} from "../lib/registry-demo.js";

// Registry lifecycle demo control surface (EX4). The snapshot and the
// simulation actions drive the real ServiceRegistry status machine through
// its public API; every visible change is a real
// expresto-server.services.status.changed event. The lib holds the runtime
// registry binding (main.ts calls bindRegistryDemoRuntime after createServer).

type StartupBody = {
  break?: unknown;
};

export default {
  route: "/demo/registry",
  handlers: [
    {
      method: "get",
      path: "/",
      secure: false,
      handler: async (_req: ExtRequest, res: ExtResponse) => {
        res.json(await getRegistryDemoSnapshot());
      }
    },
    {
      method: "post",
      path: "/startup",
      secure: "jwt",
      handler: (req: ExtRequest, res: ExtResponse) => {
        res.json(runRegistryStartupAction((req.body as StartupBody | undefined)?.break === true));
      }
    },
    {
      method: "post",
      path: "/shutdown",
      secure: "jwt",
      handler: (_req: ExtRequest, res: ExtResponse) => {
        res.json(runRegistryShutdownSimulation());
      }
    }
  ]
};
