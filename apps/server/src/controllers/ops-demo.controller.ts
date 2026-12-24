import type { ExtRequest, ExtResponse } from "expresto-server";

import {
  OPS_READINESS_MODES,
  getOpsConsoleDemoSnapshot,
  handleOpsTrace,
  setOpsReadinessMode,
  type OpsReadinessMode
} from "../lib/ops-console-demo.js";

// Ops console demo control surface (EX5). The readiness toggle arms the two
// HealthContributors that /__health aggregates; the trace route gives the
// Request-Trace widget a real endpoint whose x-request-id echo and DEBUG
// line can be observed through the ops endpoints. Everything the widget
// reads afterwards (/__health, /__logs, /__loglevel) is the untouched
// framework surface with its fail-closed JWT ops policy.

type ReadinessBody = {
  mode?: unknown;
};

export default {
  route: "/demo/ops",
  handlers: [
    {
      method: "get",
      path: "/",
      secure: false,
      handler: async (_req: ExtRequest, res: ExtResponse) => {
        res.json(getOpsConsoleDemoSnapshot());
      }
    },
    {
      method: "post",
      path: "/readiness",
      secure: "jwt",
      handler: (req: ExtRequest, res: ExtResponse) => {
        const requested = (req.body as ReadinessBody | undefined)?.mode;

        if (!OPS_READINESS_MODES.includes(requested as OpsReadinessMode)) {
          res.status(400).json({
            error: {
              code: "INVALID_READINESS_MODE",
              message: `mode must be one of: ${OPS_READINESS_MODES.join(", ")}`
            }
          });

          return;
        }

        res.json(setOpsReadinessMode(requested as OpsReadinessMode));
      }
    },
    {
      method: "get",
      path: "/trace",
      secure: "jwt",
      handler: (req: ExtRequest, res: ExtResponse) => {
        res.json(handleOpsTrace(req));
      }
    }
  ]
};
