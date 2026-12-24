  const internals = getPluginDemoInternals();

  checks.push({
    detail: startupError
      ? `createServer() rejected startup with: ${startupError.message}`
      : "createServer() unexpectedly succeeded - the broken plugin did not abort startup",
    name: "startup-aborts-on-broken-plugin",
    ok: startupError !== null && startupError.message.includes("broken demo plugin refuses to load")
  });

  const demoTrace = internals.trace.filter(entry => entry.plugin === "plugin-demo");
  const registeredStages = new Set(demoTrace.map(entry => entry.stage));

  checks.push({
    detail: `the good plugin had registered: ${["setup", "service", "controller", "witness"].filter(stage => registeredStages.has(stage as never)).join(", ")} before the failure`,
    name: "good-plugin-was-fully-registered",
    ok: ["setup", "service", "controller", "witness"].every(stage => registeredStages.has(stage as never))
  });

  checks.push({
    detail: registeredStages.has("startup")
      ? "STARTUP fired despite the failed plugin load - startup did not abort before activation"
      : "no STARTUP trace entry exists: the INITIALIZE/STARTUP hooks never ran",
    name: "startup-never-activated-anything",
    ok: !registeredStages.has("startup")
  });

  const logText = await readLogWithRetry(
    logPath,
    text => text.includes("Rolling back plugin 'broken-demo'") && text.includes("Rolling back plugin 'plugin-demo'")
  );
  const brokenRollbackIndex = logText.indexOf("Rolling back plugin 'broken-demo'");
  const goodRollbackIndex = logText.indexOf("Rolling back plugin 'plugin-demo'");

  checks.push({
    detail:
      brokenRollbackIndex >= 0 && goodRollbackIndex >= 0
        ? `log order: broken-demo at byte ${brokenRollbackIndex}, plugin-demo at byte ${goodRollbackIndex} (reverse of load order)`
        : "both rollback log lines must exist (the framework logs one per loaded plugin during rollback)",
    name: "rollback-runs-in-reverse-plugin-order",
    ok: brokenRollbackIndex >= 0 && goodRollbackIndex >= 0 && brokenRollbackIndex < goodRollbackIndex
  });
