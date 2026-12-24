// Excerpt of apps/server/src/lib/security-demo.ts: the four security pipeline
// hooks registered on the shared HookManager. beforeAuth/afterAuth fire on
// secured routes only; beforeAuthorize/afterAuthorize fire on every matched
// route, including public ones.
hookManager.on(LifecycleHook.BEFORE_AUTH, async (ctx: HookContext) => {
  const request = ctx.request as unknown as RequestLike | undefined;

  if (request) {
    recordStage(request, "beforeAuth", "secured route, credentials not validated yet");
  }
});

hookManager.on(LifecycleHook.AFTER_AUTH, async (ctx: HookContext) => {
  const request = ctx.request as unknown as RequestLike | undefined;

  if (!request) {
    return;
  }

  recordStage(request, "authenticate", "framework credential check passed");
  recordStage(request, "afterAuth", describeUser(request));
});

hookManager.on(LifecycleHook.BEFORE_AUTHORIZE, async (ctx: HookContext) => {
  const request = ctx.request as unknown as RequestLike | undefined;

  if (!request) {
    return;
  }

  const path = requestPath(request);

  if (takesForbiddenDemoRoute(path)) {
    recordStage(request, "beforeAuthorize", "resource policy: deny (throwing HttpError 403)");
    throw new HttpError(403, FORBIDDEN_DENY_MESSAGE);
  }

  recordStage(request, "beforeAuthorize", "resource policy: allow");
});

hookManager.on(LifecycleHook.AFTER_AUTHORIZE, async (ctx: HookContext) => {
  const request = ctx.request as unknown as RequestLike | undefined;

  if (request) {
    recordStage(request, "afterAuthorize", "pipeline passed, handing over to the controller");
  }
});
