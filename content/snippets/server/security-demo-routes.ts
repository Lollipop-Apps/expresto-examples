// Excerpt of apps/server/src/controllers/security-demo.controller.ts: the
// two demo resources with opposite beforeAuthorize outcomes. The forbidden
// handler is unreachable by design; the hook denies with 403 first.
export default {
  route: "/demo/security",
  handlers: [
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
        res.status(500).json({
          ok: false,
          problem: "the beforeAuthorize deny rule did not block this request",
          resource: "forbidden"
        });
      }
    }
  ]
};
