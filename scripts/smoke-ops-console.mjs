#!/usr/bin/env node
// Ops console smoke test (EXPSTO-EX5).
//
// Proves the ops-console acceptance criteria against a started server:
//   A. fail-closed ops policy: all ops routes answer 401 without a token.
//   B. own HealthContributors visible in /__health (source: contributor).
//   C. readiness flip: armed contributor -> 503 envelope, liveness alive.
//   D. hanging contributor -> per-contributor timeout detail, still answers.
//   E. /__loglevel GET+PUT roundtrip incl. 400 INVALID_LOG_LEVEL and the
//      DEBUG line appearing in the application log while debug is active.
//   F. request-id echo: custom, unsafe (sanitized), overlong (capped 200),
//      missing (UUID fallback) + structured completion line with duration.
//   G. redaction: /__config masks secrets, /__services exposes metadata only.
//   H. /__metrics behind the ops policy (E7 hardening, ADR-019): 401 without
//      a token (swept in A); with the ops token the exposition contains
//      http_requests_total and process metrics.
//
// The script restores readiness mode and log level before exiting.
//
// Usage: node scripts/smoke-ops-console.mjs [--base-url http://127.0.0.1:3100]
//        [--username demo] [--password «redacted-secret»]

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
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` :: ${detail}` : ""}`);
}

async function login() {
  const basic = Buffer.from(`${args.username}:${args.password}`).toString("base64");
  const response = await fetch(`${args.baseUrl}/api/auth/login`, {
    headers: { Authorization: `Basic ${basic}` },
    method: "POST"
  });

  if (!response.ok) {
    throw new Error(`Login failed with HTTP ${response.status}.`);
  }

  const body = await response.json();

  return body.token;
}

function api(token, path, options = {}) {
  const headers = { ...(options.headers ?? {}) };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (options.json !== undefined) {
    headers["content-type"] = "application/json";
  }

  return fetch(`${args.baseUrl}${path}`, {
    body: options.json === undefined ? undefined : JSON.stringify(options.json),
    headers,
    method: options.method ?? "GET"
  });
}

function sleep(ms) {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

// The structured completion line lands when the response finishes and
// log4js flushes; poll the ops log tail until the id shows up or time runs out.
async function waitForLogLine(token, needle, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const response = await api(token, "/api/__logs/application?lines=120");
    const text = response.ok ? await response.text() : "";
    const line = text.split("\n").find(entry => entry.includes(needle));

    if (line) {
      return line.trim();
    }

    await sleep(400);
  }

  return null;
}

async function main() {
  const token = await login();

  // A. fail-closed ops policy (EX4 hardening, shown not bypassed). The
  // /__metrics route joined the policy with the E7 hardening (framework
  // 1.4.0, ADR-019) even though it is mounted outside the contextRoot.
  const opsPaths = [
    ["GET", "/api/__health"],
    ["GET", "/api/__services"],
    ["GET", "/api/__routes"],
    ["GET", "/api/__config"],
    ["GET", "/api/__loglevel"],
    ["PUT", "/api/__loglevel"],
    ["GET", "/api/__logs/application?lines=5"],
    ["GET", "/__metrics"]
  ];

  for (const [method, path] of opsPaths) {
    const response = await api(null, path, { json: method === "PUT" ? { level: "info" } : undefined, method });
    record(`A fail-closed ${method} ${path} without token -> 401`, response.status === 401, `HTTP ${response.status}`);
  }

  // B. contributors registered and recognizable.
  const healthOk = await api(token, "/api/__health");
  const healthBody = await healthOk.json();
  record("B GET /__health with token -> 200", healthOk.status === 200, `HTTP ${healthOk.status}`);
  record(
    "B demoPaymentGateway is a contributor dependency",
    healthBody.dependencies?.demoPaymentGateway?.source === "contributor" &&
      healthBody.dependencies.demoPaymentGateway.ok === true,
    JSON.stringify(healthBody.dependencies?.demoPaymentGateway)
  );
  record(
    "B demoSlowProbe is a contributor dependency",
    healthBody.dependencies?.demoSlowProbe?.source === "contributor",
    JSON.stringify(healthBody.dependencies?.demoSlowProbe)
  );

  // C. readiness flip 200 -> 503 -> 200, liveness stays green.
  await api(token, "/api/demo/ops/readiness", { json: { mode: "fail" }, method: "POST" });
  const health503 = await api(token, "/api/__health");
  const body503 = await health503.json();
  record("C armed fail contributor -> /__health 503", health503.status === 503, `HTTP ${health503.status}`);
  record(
    "C readiness.failedDependencies names the contributor",
    body503.status === "unhealthy" && body503.readiness?.failedDependencies?.includes("demoPaymentGateway") === true,
    JSON.stringify(body503.readiness)
  );
  record("C liveness.alive stays true at 503", body503.liveness?.alive === true, JSON.stringify(body503.liveness));

  await api(token, "/api/demo/ops/readiness", { json: { mode: "healthy" }, method: "POST" });
  const healthBack = await api(token, "/api/__health");
  record("C healthy again -> /__health 200", healthBack.status === 200, `HTTP ${healthBack.status}`);

  // D. hanging contributor is rated failed via its 300ms timeout (ADR-017).
  await api(token, "/api/demo/ops/readiness", { json: { mode: "hang" }, method: "POST" });
  const healthHang = await api(token, "/api/__health");
  const bodyHang = await healthHang.json();
  const slowDetail = bodyHang.dependencies?.demoSlowProbe?.detail ?? "";
  record("D hang mode -> /__health still answers (503)", healthHang.status === 503, `HTTP ${healthHang.status}`);
  record(
    "D timeout detail proves per-contributor timeout",
    slowDetail.includes("timed out after 300ms"),
    slowDetail
  );
  await api(token, "/api/demo/ops/readiness", { json: { mode: "healthy" }, method: "POST" });

  // E. /__loglevel roundtrip against the real application log.
  const levelBefore = await (await api(token, "/api/__loglevel")).json();
  record("E GET /__loglevel reports baseline", typeof levelBefore.application === "string", JSON.stringify(levelBefore));

  const putDebug = await api(token, "/api/__loglevel", { json: { level: "debug" }, method: "PUT" });
  const putDebugBody = await putDebug.json();
  record(
    "E PUT debug -> both categories DEBUG",
    putDebug.status === 200 &&
      putDebugBody.application?.toUpperCase() === "DEBUG" &&
      putDebugBody.access?.toUpperCase() === "DEBUG",
    JSON.stringify(putDebugBody)
  );

  const badLevel = await api(token, "/api/__loglevel", { json: { level: "loud" }, method: "PUT" });
  const badLevelBody = await badLevel.json().catch(() => ({}));
  record(
    "E PUT invalid level -> 400 INVALID_LOG_LEVEL",
    badLevel.status === 400 && badLevelBody.error?.code === "INVALID_LOG_LEVEL",
    `HTTP ${badLevel.status} ${JSON.stringify(badLevelBody)}`
  );

  const debugTraceId = `ex5-smoke-debug-${Date.now()}`;
  await api(token, "/api/demo/ops/trace", { headers: { "x-request-id": debugTraceId } });
  const debugLine = await waitForLogLine(token, debugTraceId);
  const debugVisible = Boolean(debugLine && debugLine.includes("ops console trace request handled") && debugLine.toUpperCase().includes("DEBUG"));
  record("E DEBUG line visible while level=debug", debugVisible, debugLine ?? "no log line found");

  await api(token, "/api/__loglevel", { json: { level: "info" }, method: "PUT" });
  const infoTraceId = `ex5-smoke-info-${Date.now()}`;
  await api(token, "/api/demo/ops/trace", { headers: { "x-request-id": infoTraceId } });
  await sleep(1200);
  const tailAfterRestore = await (await api(token, "/api/__logs/application?lines=120")).text();
  const infoLines = tailAfterRestore.split("\n").filter(entry => entry.includes(infoTraceId));
  const completionLine = infoLines.find(entry => entry.includes("request completed"));
  const debugAgain = infoLines.find(entry => entry.toUpperCase().includes("DEBUG"));
  record("E after restore: DEBUG line suppressed again", !debugAgain, debugAgain ?? "suppressed");
  record("E completion line exists at INFO level", Boolean(completionLine), completionLine ?? "missing");

  // F. request-id echo and sanitization.
  const customId = `ex5-smoke-trace-${Date.now()}`;
  const customProbe = await api(token, "/api/demo/ops/trace", { headers: { "x-request-id": customId } });
  record("F custom x-request-id echoed verbatim", customProbe.headers.get("x-request-id") === customId, `echo=${customProbe.headers.get("x-request-id")}`);

  const unsafeProbe = await api(token, "/api/demo/ops/trace", { headers: { "x-request-id": "ex5!!<> trace #demo" } });
  const unsafeEcho = unsafeProbe.headers.get("x-request-id");
  record("F unsafe characters stripped from echo", unsafeEcho === "ex5tracedemo", `echo=${unsafeEcho}`);

  const overlongProbe = await api(token, "/api/demo/ops/trace", { headers: { "x-request-id": `ex5-overlong-${"x".repeat(260)}` } });
  const overlongEcho = overlongProbe.headers.get("x-request-id") ?? "";
  record(
    "F overlong id capped at 200 characters",
    overlongEcho.length === 200 && overlongEcho.startsWith("ex5-overlong-"),
    `length=${overlongEcho.length}`
  );

  const missingProbe = await api(token, "/api/demo/ops/trace");
  const missingEcho = missingProbe.headers.get("x-request-id") ?? "";
  record(
    "F missing header -> generated UUID echoed",
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(missingEcho),
    `echo=${missingEcho.slice(0, 13)}...`
  );

  const completionRaw = await waitForLogLine(token, customId);
  let completionOk = false;
  let completionDetail = completionRaw ?? "no log line for custom id";

  if (completionRaw) {
    try {
      const parsed = JSON.parse(completionRaw);
      // The application log uses the log4js JSON layout: operational fields
      // ride inside `data` (object form for structured payload lines).
      const payload =
        parsed.data && !Array.isArray(parsed.data) ? parsed.data : parsed;

      completionOk = payload.requestId === customId && typeof payload.duration === "number";
      completionDetail = `requestId=${payload.requestId} duration=${payload.duration}ms status=${payload.status}`;
    } catch {
      completionDetail = `line is not structured JSON: ${completionRaw.slice(0, 120)}`;
    }
  }

  record("F structured completion line with requestId + duration", completionOk, completionDetail);

  // G. redaction.
  const configBody = await (await api(token, "/api/__config")).json();
  record(
    "G /__config masks jwt secret and basic users",
    configBody.auth?.jwt?.secret === "***" && configBody.auth?.basic?.users?.demo === "***",
    `jwt.secret=${configBody.auth?.jwt?.secret} basic.users.demo=${JSON.stringify(configBody.auth?.basic?.users)}`
  );

  const servicesBody = await (await api(token, "/api/__services")).json();
  const allowedKeys = new Set(["dependsOn", "health", "kind", "name", "status"]);
  const strayKeys = servicesBody.services
    .flatMap(entry => Object.keys(entry))
    .filter(key => !allowedKeys.has(key));
  record(
    "G /__services exposes registry metadata only (no instances)",
    Array.isArray(servicesBody.services) && strayKeys.length === 0,
    `entries=${servicesBody.services.length} strayKeys=${strayKeys.join(",") || "none"}`
  );

  // H. metrics behind the ops policy (E7 hardening, ADR-019): the 401
  // without a token is swept in A; here the authenticated read must serve
  // the exposition.
  const metricsResponse = await api(token, "/__metrics");
  const metricsText = await metricsResponse.text();
  record("H /__metrics readable with ops token", metricsResponse.status === 200, `HTTP ${metricsResponse.status}`);
  record(
    "H metrics contain http_requests_total + process metrics",
    metricsText.includes("http_requests_total") && metricsText.includes("process_cpu_seconds_total"),
    "exposition contains both"
  );

  const failed = results.filter(entry => !entry.ok);

  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch(error => {
  console.error("Smoke run failed:", error);
  process.exit(1);
});
