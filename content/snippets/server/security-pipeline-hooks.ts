  hookManager.on(LifecycleHook.BEFORE_AUTH, async (ctx: HookContext) => {
    const request = ctx.request as unknown as RequestLike | undefined;

    if (request) {
      recordStage(request, "beforeAuth", "secured route, credentials not validated yet");
    }
  });

  // afterAuth: secured routes only, req.auth is set. The framework-internal
  // authenticate stage ran between beforeAuth and here, so it is synthesized.
  hookManager.on(LifecycleHook.AFTER_AUTH, async (ctx: HookContext) => {
    const request = ctx.request as unknown as RequestLike | undefined;

    if (!request) {
      return;
    }

    recordStage(request, "authenticate", "framework credential check passed");
    recordStage(request, "afterAuth", describeUser(request));
  });

  // beforeAuthorize: every matched route, including public ones. This is the
  // resource-level authorization point and where the demo deny rule lives.
  hookManager.on(LifecycleHook.BEFORE_AUTHORIZE, async (ctx: HookContext) => {
    const request = ctx.request as unknown as RequestLike | undefined;

    if (!request) {
      return;
    }

    const path = requestPath(request);

    if (takesForbiddenDemoRoute(path)) {
      recordStage(request, "beforeAuthorize", "resource policy: deny (throwing HttpError 403)");
      // Blocking semantics per lifecycle docs: a thrown HttpError becomes
      // the response status, the request never reaches the controller, and
      // the decision event reports result=denied with this status/error.
      throw new HttpError(403, FORBIDDEN_DENY_MESSAGE);
    }

    recordStage(request, "beforeAuthorize", "resource policy: allow");
  });
