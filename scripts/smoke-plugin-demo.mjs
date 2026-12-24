#!/usr/bin/env node
// Plugin System smoke test (EXPSTO-EXP).
//
// Proves the plugin acceptance criteria against a started server:
//   A. the demo plugin loaded: its snapshot route answers and the lifecycle
//      trace shows setup before INITIALIZE and STARTUP activation.
//   B. the plugin service is in the registry (authenticated /__services)
//      with a health() report.
//   C. the plugin controller routes are in /__routes with source
//      plugin:plugin-demo (public snapshot + two jwt scenario routes) and
//      the route catalog on the controllers page lists them.
//   D. authorize witness: a permitted and a denied lab decision both bump
//      the plugin witness counter and gain a pluginWitness stage on the
//      Security page trace.
//   E. rollback scenario: real child process, all contract checks pass.
//   F. graceful scenario: real worker child process, live
//      register -> activate -> deactivate trace, exit 0.
//
// Usage: node scripts/smoke-plugin-demo.mjs [--base-url http://127.0.0.1:3100]
//        [--username demo] [--password «redac...et»]

function parseArgs(argv) {
  const args = {
    baseUrl: "http://127.0.0.1:3100",
    password: "showcase-2026!",
    username: "demo"
  };

  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = argv[index + 1];

    if (!value) {
      continue;
    }

    if (flag === "--base-url") {
      args.baseUrl = value;
    } else if (flag === "--username") {
      args.username = value;
    } else if (flag === "--password") {
      args.password = value;
    }
  }

  return args;
}

const args = parseArgs(process.argv);
const results = [];

function record(name, ok, detail) {
  results.push({ detail, name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} :: ${detail}`);
}

async function api(token, path, init = {}) {
  const response = await fetch(`${args.baseUrl}${path}`, {
    ...init,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers
    }
  });

  return response;
}

async function main() {
  const loginResponse = await fetch(`${args.baseUrl}/api/auth/login`, {
    headers: {
      Authorization: `Basic ${Buffer.from(`${args.username}:${args.password}`).toString("base64")}`
    },
    method: "POST"
  });
  const { token } = await loginResponse.json();

  if (!token) {
    console.error("login failed - cannot continue");
    process.exit(1);
  }

  // A. plugin snapshot + lifecycle ordering.
  const snapshotResponse = await fetch(`${args.baseUrl}/api/plugins-demo/`);
  const snapshot = await snapshotResponse.json();
  record(
    "A plugin snapshot route answers (plugin-owned controller)",
    snapshotResponse.status === 200 && snapshot.config?.name === "plugin-demo",
    `HTTP ${snapshotResponse.status} name=${snapshot.config?.name}`
  );

  // The boot ledger is captured at record time (first entry per stage, never
  // truncated), NOT reconstructed from the 40-entry trace ring: authorize
  // witness traffic from other lab requests rotates setup/INITIALIZE/STARTUP
  // out of the ring, so a shared-server suite run must not read the order
  // from lifecycle.trace (t_a86509f2). Reordering the setup registrations or
  // the INITIALIZE/STARTUP hooks flips boot.order and FAILs here.
  const bootOrder = snapshot.lifecycle?.boot?.order ?? [];
  const bootTimes = snapshot.lifecycle?.boot?.recordedAt ?? {};
  const position = stage => bootOrder.indexOf(stage);

  record(
    "A lifecycle trace shows setup -> INITIALIZE -> STARTUP in documented order",
    ["initialize", "setup", "startup"].every(stage => position(stage) !== -1) &&
      position("setup") < position("initialize") &&
      position("initialize") < position("startup"),
    `bootOrder=${bootOrder.join(">")} setup=${bootTimes.setup} initialize=${bootTimes.initialize} startup=${bootTimes.startup}`
  );
  record(
    "A plugin registered service + controller + subscription during setup",
    ["controller", "service", "witness"].every(
      stage =>
        position("setup") !== -1 &&
        position("initialize") !== -1 &&
        position("setup") < position(stage) &&
        position(stage) < position("initialize")
    ),
    `bootOrder=${bootOrder.join(">")}`
  );

  // B. registry entry via the authenticated ops endpoint.
  const servicesResponse = await api(token, "/api/__services");
  const servicesBody = await servicesResponse.json();
  const pluginService = servicesBody.services?.find(entry => entry.name === "pluginDemoWitness");
  record(
    "B /__services lists the plugin service with health()",
    Boolean(pluginService) && pluginService.health?.ok === true,
    pluginService ? `status=${pluginService.status} health=${JSON.stringify(pluginService.health)}` : "pluginDemoWitness missing"
  );

  // C. route catalog entries.
  const routesBody = await (await api(token, "/api/__routes")).json();
  const pluginRoutes = routesBody.filter?.(entry => entry.controller === "plugin:plugin-demo") ?? [];
  record(
    "C /__routes contains the three plugin routes with source plugin:plugin-demo",
    pluginRoutes.length === 3 &&
      pluginRoutes.some(entry => entry.fullPath === "/api/plugins-demo/" && entry.secure === "none") &&
      pluginRoutes.filter(entry => entry.secure === "jwt").length === 2,
    `pluginRoutes=${pluginRoutes.map(entry => `${entry.method} ${entry.fullPath}(${entry.secure})`).join(" ")}`
  );

  const coreBody = await (await fetch(`${args.baseUrl}/api/demo/core-features`)).json();
  const catalogPaths = (coreBody.controllers ?? []).map(entry => entry.path);
  record(
    "C controllers page catalog lists the plugin routes",
    catalogPaths.includes("/api/plugins-demo/") &&
      catalogPaths.includes("/api/plugins-demo/scenarios/rollback") &&
      catalogPaths.includes("/api/plugins-demo/scenarios/graceful"),
    `catalog=${catalogPaths.filter(path => path.includes("plugins-demo")).join(" ")}`
  );

  // D. authorize witness on lab decisions.
  const before = snapshot.lifecycle?.witness?.observed ?? 0;
  const permittedResponse = await api(token, "/api/demo/security/permitted");
  const forbiddenResponse = await api(token, "/api/demo/security/forbidden");
  await new Promise(resolve => setTimeout(resolve, 400));
  const snapshotAfter = await (await fetch(`${args.baseUrl}/api/plugins-demo/`)).json();
  const after = snapshotAfter.lifecycle?.witness?.observed ?? 0;
  record(
    "D plugin witness counter grew across a permitted (200) and a denied (403) decision",
    permittedResponse.status === 200 &&
      forbiddenResponse.status === 403 &&
      after >= before + 2,
    `permitted=${permittedResponse.status} forbidden=${forbiddenResponse.status} witness ${before} -> ${after}`
  );

  const securityBody = await (await fetch(`${args.baseUrl}/api/demo/security`)).json();
  const forbiddenTrace = securityBody.recentTraces?.find(entry => entry.path.endsWith("/forbidden"));
  const permittedTrace = securityBody.recentTraces?.find(entry => entry.path.endsWith("/permitted"));
  record(
    "D Security page traces carry the pluginWitness stage (denied + allowed)",
    forbiddenTrace?.stages?.some(entry => entry.stage === "pluginWitness") === true &&
      permittedTrace?.stages?.some(entry => entry.stage === "pluginWitness") === true,
    `forbidden stages=${(forbiddenTrace?.stages ?? []).map(s => s.stage).join(",")} permitted stages=${(permittedTrace?.stages ?? []).map(s => s.stage).join(",")}`
  );

  // E. rollback scenario (real child process).
  const rollbackResponse = await api(token, "/api/plugins-demo/scenarios/rollback", { method: "POST" });
  const rollback = await rollbackResponse.json();
  const rollbackChecks = rollback.evidence?.checks ?? [];
  record(
    "E rollback scenario: all contract checks pass",
    rollback.ok === true && rollbackChecks.length === 8 && rollbackChecks.every(check => check.ok),
    `ok=${rollback.ok} exit=${rollback.exitCode} checks=${rollbackChecks.filter(c => c.ok).length}/${rollbackChecks.length} ` +
      rollbackChecks.filter(c => !c.ok).map(c => c.name).join(",")
  );
  const rollbackLog = (rollback.evidence?.logLines ?? []).join("\n");
  record(
    "E rollback log shows reverse-order rollback + plugin cleanup",
    rollbackLog.includes("Rolling back plugin 'broken-demo'") &&
      rollbackLog.includes("Rolling back plugin 'plugin-demo'") &&
      rollbackLog.indexOf("Rolling back plugin 'broken-demo'") <
        rollbackLog.indexOf("Rolling back plugin 'plugin-demo'") &&
      rollbackLog.includes("plugin 'plugin-demo' rolled back"),
    `logLines=${rollback.evidence?.logLines?.length ?? 0}`
  );

  // F. graceful scenario (live deactivate).
  const gracefulResponse = await api(token, "/api/plugins-demo/scenarios/graceful", { method: "POST" });
  const graceful = await gracefulResponse.json();
  const gracefulChecks = graceful.evidence?.checks ?? [];
  record(
    "F graceful scenario: all checks pass with exit 0",
    graceful.ok === true && gracefulChecks.length === 5 && gracefulChecks.every(check => check.ok),
    `ok=${graceful.ok} exit=${graceful.exitCode} checks=${gracefulChecks.filter(c => c.ok).length}/${gracefulChecks.length} ` +
      gracefulChecks.filter(c => !c.ok).map(c => c.name).join(",")
  );
  const gracefulStages = new Set((graceful.evidence?.trace ?? []).map(entry => entry.stage));
  record(
    "F graceful trace shows register -> activate -> deactivate (SHUTDOWN + service shutdown)",
    ["startup", "shutdown", "service-shutdown"].every(stage => gracefulStages.has(stage)) &&
      !gracefulStages.has("cleanup"),
    `stages=${[...gracefulStages].join(",")}`
  );

  // G. witness-driven health detail stays live on the registry entry.
  const servicesAfter = await (await api(token, "/api/__services")).json();
  const pluginServiceAfter = servicesAfter.services?.find(entry => entry.name === "pluginDemoWitness");
  const healthDetail = pluginServiceAfter?.health?.detail ?? "";
  record(
    "G plugin service health() reflects the live witness counter",
    healthDetail.includes("witnessed") && Number(healthDetail.match(/\d+/)?.[0] ?? 0) >= after,
    `health detail: ${healthDetail}`
  );

  const failed = results.filter(entry => !entry.ok);

  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch(error => {
  console.error("Smoke run failed:", error);
  process.exit(1);
});
