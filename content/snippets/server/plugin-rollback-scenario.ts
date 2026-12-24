// Excerpt of the rollback scenario runner (apps/server/src/plugins/plugin-scenario-runner.ts).
// The runner boots a real createServer() with [plugin-demo, broken-demo]; the
// second plugin throws. These are the assertions the Plugin System page shows
// as PASS/FAIL evidence after the child process exits.

const internals = getPluginDemoInternals();

checks.push({
  name: "startup-aborts-on-broken-plugin",
  ok: startupError !== null && startupError.message.includes("broken demo plugin refuses to load"),
  detail: `createServer() rejected startup with: ${startupError?.message}`
});

checks.push({
  name: "startup-never-activated-anything",
  ok: !registeredStages.has("startup"),
  detail: "no STARTUP trace entry exists: the INITIALIZE/STARTUP hooks never ran"
});

checks.push({
  name: "rollback-runs-in-reverse-plugin-order",
  ok: brokenRollbackIndex >= 0 && goodRollbackIndex >= 0 && brokenRollbackIndex < goodRollbackIndex,
  detail: "log order: 'Rolling back plugin broken-demo' precedes 'Rolling back plugin plugin-demo'"
});

checks.push({
  name: "plugin-services-removed-from-registry",
  ok: witnessServiceGone && brokenServiceGone,
  detail: "servicesAccess.has('pluginDemoWitness') = false, has('brokenDemoService') = false"
});

checks.push({
  name: "event-subscription-removed",
  ok: witnessAfter === witnessBefore,
  detail: "emitting the decision event after rollback left the witness counter unchanged"
});

checks.push({
  name: "port-never-bound",
  ok: refused,
  detail: `connecting to 127.0.0.1:${ROLLBACK_PORT} was refused - the failed runtime never bound the port`
});
