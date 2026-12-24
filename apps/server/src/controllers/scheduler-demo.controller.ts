import type { ExtRequest, ExtResponse } from "expresto-server";
import { BadRequestError } from "expresto-server";

import {
  armFlakyDemo,
  armSlowDemo,
  getSchedulerDemoSnapshot,
  type FlakyDemoMode
} from "../lib/scheduler-demo.js";

// Scheduler reliability demo control surface (EX4, Francesco F6). The GET
// snapshot rides along for completeness; the scheduler page itself reads it
// through the shared /api/demo/live-demo polling snapshot. The POST routes
// are the arm buttons: they only flip demo state, the framework scheduler
// stays the single owner of timeout, retry, backoff, and the guard.

type ArmBody = {
  mode?: unknown;
};

type SlowBody = {
  enabled?: unknown;
};

const FLAKY_MODES: FlakyDemoMode[] = ["fail", "succeed", "timeout"];

export default {
  route: "/demo/scheduler",
  handlers: [
    {
      method: "get",
      path: "/snapshot",
      secure: false,
      handler: (_req: ExtRequest, res: ExtResponse) => {
        res.json(getSchedulerDemoSnapshot());
      }
    },
    {
      method: "post",
      path: "/arm",
      secure: "jwt",
      handler: (req: ExtRequest, res: ExtResponse) => {
        const mode = (req.body as ArmBody | undefined)?.mode;

        if (typeof mode !== "string" || !FLAKY_MODES.includes(mode as FlakyDemoMode)) {
          throw new BadRequestError(
            `mode must be one of: ${FLAKY_MODES.join(", ")}.`
          );
        }

        const armed = armFlakyDemo(mode as FlakyDemoMode);

        res.json({
          armed,
          note:
            armed === "succeed"
              ? "flakyDemo is disarmed; the next run succeeds again."
              : `The next flakyDemo run (every attempt of it, per the 1 + retry budget) will behave as "${armed}".`
        });
      }
    },
    {
      method: "post",
      path: "/slow",
      secure: "jwt",
      handler: (req: ExtRequest, res: ExtResponse) => {
        const enabled = (req.body as SlowBody | undefined)?.enabled === true;
        const armed = armSlowDemo(enabled);

        res.json({
          armed,
          note: armed
            ? "The next slowDemo run takes 9s; every colliding cron trigger produces job.skipped (reason=running)."
            : "slowDemo is disarmed; runs are fast again."
        });
      }
    }
  ]
};
