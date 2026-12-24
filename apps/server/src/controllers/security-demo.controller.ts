import type { ExtRequest, ExtResponse } from "expresto-server";

import { getSecurityDemoRuntime } from "../lib/security-demo.js";

// Security lab routes (EX3). The snapshot route is public and deliberately
// outside the traced scope so polling cannot feed its own trace. The two
// resource routes are JWT-secured so the full pipeline (beforeAuth,
// authenticate, afterAuth, beforeAuthorize, afterAuthorize) runs for every
// click, and the beforeAuthorize hook denies the forbidden resource with 403
// before the controller is ever reached.
export default {
  route: "/demo/security",
  handlers: [
    {
      method: "get",
      path: "/",
      secure: false,
      handler: (_req: ExtRequest, res: ExtResponse) => {
        res.json(getSecurityDemoRuntime());
      }
    },
    {
      method: "get",
      path: "/permitted",
      secure: "jwt",
      handler: (req: ExtRequest, res: ExtResponse) => {
        res.json({
          allowedBy: "beforeAuthorize hook: allow",
          deliveredBy: "apps/server/src/controllers/security-demo.controller.ts",
          identity: (req as ExtRequest & { user?: Record<string, unknown> }).user ?? null,
          ok: true,
          resource: "permitted"
        });
      }
    },
    {
      method: "get",
      path: "/forbidden",
      secure: "jwt",
      handler: (_req: ExtRequest, res: ExtResponse) => {
        // Unreachable by design: the beforeAuthorize hook throws HttpError(403).
        // If this body ever answers, the deny rule is broken and the UI shows
        // the inconsistency instead of hiding it.
        res.status(500).json({
          ok: false,
          problem: "the beforeAuthorize deny rule did not block this request",
          resource: "forbidden"
        });
      }
    }
  ]
};
