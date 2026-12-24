// Preview capture run (EXPSTO-EXPV, Francesco F12/F14).
//
// Records fresh data for every mock under content/preview/ from a RUNNING
// live server, so the committed static preview (preview/) always replays
// real evidence instead of hand-written fixtures. This is the documented
// capture path: run the server, run this script, review the diff, rebuild
// the preview (npm run build) and commit both.
//
// Usage:
//   npm run start                          # live server on :3100
//   node scripts/capture-preview.mjs       # capture against 127.0.0.1:3100
//
// Options:
//   --base <url>        server base URL (default http://127.0.0.1:3100)
//   --user <name>       demo login username (default: the public demo user)
//   --password <pw>     demo login password (default: the public demo password)
//   --out <dir>         output directory (default content/preview)
//
// Freshness rule (README): re-run this capture whenever the demo runtime,
// the framework version, or any ops/websocket/scheduler configuration
// changed - and at least once per release cycle - then rebuild the preview.
//
// Transformation rules (kept honest, see preview/README.md):
//   - bootstrap.json: live snapshot fields are kept, but the preview-only
//     identity fields (mode/title/message/webDelivery/previewIndex) are
//     overridden so the static build still identifies itself as preview.
//   - auth-session.json: the real login response is recorded; mode is set
//     to "preview" and features are dropped (the client merges them from
//     content/features/navigation.json).
//   - ops-console.json: composed from the real ops endpoints; the demoNote
//     stays a constant because it is page copy, not runtime data.
//   - every file gets its top-level `source` normalized to the mock path.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, "..");

const args = process.argv.slice(2);

function readFlag(name, fallback) {
  const index = args.indexOf(`--${name}`);

  return index !== -1 && args[index + 1] !== undefined ? args[index + 1] : fallback;
}

const base = readFlag("base", "http://127.0.0.1:3100").replace(/\/$/, "");
const username = readFlag("user", "demo");
const password = readFlag("password", "showcase-2026!");
const outDir = resolve(repositoryRoot, readFlag("out", "content/preview"));

const PREVIEW_IDENTITY = {
  mode: "preview",
  title: "Static Repository Preview",
  message:
    "This index.html was opened directly from the repository. API calls are replaced with curated preview data until the expresto-server runtime is started.",
  webDelivery: "preview/index.html",
  previewIndex: "preview/index.html"
};

const failures = [];
const captured = new Map();

async function fetchJson(path, { token = null, basic = null, method = "GET", label = path } = {}) {
  const headers = {};

  if (basic) {
    headers.Authorization = `Basic ${Buffer.from(`${basic[0]}:${basic[1]}`).toString("base64")}`;
  } else if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${base}${path}`, { headers, method });
  const text = await response.text();

  if (!response.ok && !label.startsWith("expect-401")) {
    throw new Error(`${method} ${path} answered HTTP ${response.status}: ${text.slice(0, 200)}`);
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${method} ${path} answered with non-JSON body: ${text.slice(0, 200)}`);
  }
}

async function fetchText(path, { token = null } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${base}${path}`, { headers });

  if (!response.ok) {
    throw new Error(`GET ${path} answered HTTP ${response.status}.`);
  }

  return response.text();
}

// Mirrors parsePrometheusText in apps/web/src/lib/ops-console-runtime.ts.
function parsePrometheusText(text) {
  const typeByName = new Map();
  const rows = [];

  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();

    if (line.length === 0) {
      continue;
    }

    if (line.startsWith("#")) {
      const typeMatch = /^#\s*TYPE\s+(\S+)\s+(\S+)/.exec(line);

      if (typeMatch) {
        typeByName.set(typeMatch[1], typeMatch[2]);
      }

      continue;
    }

    const separator = line.search(/[\s{]/);
    const name = separator === -1 ? line : line.slice(0, separator);
    const rest = separator === -1 ? "" : line.slice(separator);
    const labelsMatch = /^\{([^}]*)\}/.exec(rest);
    const value = line.slice(line.lastIndexOf(" ") + 1);

    rows.push({ labels: labelsMatch ? labelsMatch[1] : "", name, type: typeByName.get(name) ?? "", value });
  }

  return rows;
}

async function run() {
  // 1. Login first: everything ops-backed needs the workspace JWT.
  const login = await fetchJson("/api/auth/login", {
    basic: [username, password],
    method: "POST",
    label: "POST /api/auth/login"
  });
  const token = login.token;

  // 2. Bootstrap snapshot with the preview identity overrides.
  const health = await fetchJson("/api/system/health");
  captured.set("bootstrap.json", {
    ...health,
    ...PREVIEW_IDENTITY,
    source: "content/preview/bootstrap.json"
  });

  // 3. Recorded session for the offline login twin.
  captured.set("auth-session.json", {
    demoCredentials: {
      username,
      password,
      hint: "These credentials are fixed for the documentation workspace."
    },
    session: {
      ...login,
      mode: "preview",
      source: "content/preview/auth-session.json"
    }
  });

  captured.set("core-features.json", await normalizeSource(await fetchJson("/api/demo/core-features"), "core-features.json"));
  captured.set("live-runtime.json", await normalizeSource(await fetchJson("/api/demo/live-demo"), "live-runtime.json"));
  captured.set("security.json", await normalizeSource(await fetchJson("/api/demo/security"), "security.json"));
  captured.set("registry-demo.json", await normalizeSource(await fetchJson("/api/demo/registry"), "registry-demo.json"));

  const servicesBody = await fetchJson("/api/__services", { token });
  captured.set("ops-services.json", servicesBody);

  const [healthBody, unauthorizedBody, routesBody, configBody, loglevelBody, metricsText, logText, pluginBody] =
    await Promise.all([
      fetchJson("/api/__health", { token }),
      fetchUnauthorizedHealth(),
      fetchJson("/api/__routes", { token }),
      fetchJson("/api/__config", { token }),
      fetchJson("/api/__loglevel", { token }),
      fetchText("/__metrics", { token }),
      fetchText("/api/__logs/application?lines=300", { token }),
      fetchJson("/api/plugins-demo/", { token })
    ]);

  async function fetchUnauthorizedHealth() {
    const response = await fetch(`${base}/api/__health`);

    if (response.status !== 401) {
      throw new Error(`Expected the unauthenticated /__health probe to answer 401, got ${response.status}.`);
    }

    return response.json();
  }

  captured.set("ops-console.json", {
    config: configBody,
    demoNote: await readExistingDemoNote(),
    health: healthBody,
    loglevel: loglevelBody,
    metrics: parsePrometheusText(metricsText),
    routes: Array.isArray(routesBody) ? routesBody : routesBody.routes ?? [],
    services: servicesBody,
    unauthorized: {
      ...unauthorizedBody,
      note: "Recorded from the live server: the ops surface is fail-closed and answers 401 without the workspace JWT."
    }
  });

  captured.set("plugin-demo.json", pluginBody);

  const contextDemoLines = logText
    .split("\n")
    .map(line => line.trim())
    .filter(line => line.includes("[contextDemo]"))
    .slice(-8);

  captured.set("scheduler-logs.json", {
    capturedAt: new Date().toISOString(),
    lines: contextDemoLines,
    source: "content/preview/scheduler-logs.json"
  });
}

async function readExistingDemoNote() {
  try {
    const existing = JSON.parse(await readFile(resolve(outDir, "ops-console.json"), "utf8"));

    if (typeof existing.demoNote === "string" && existing.demoNote.length > 0) {
      return existing.demoNote;
    }
  } catch {
    // No previous capture: fall through to the constant fallback.
  }

  return (
    "Demo readiness surface: demoPaymentGateway and demoSlowProbe are HealthContributors " +
    "registered via addHealthContributor; arming them from the readiness lab turns " +
    "GET /__health red (503) while liveness stays green."
  );
}

function normalizeSource(payload, fileName) {
  if (payload && typeof payload === "object" && "source" in payload && typeof payload.source === "string") {
    return { ...payload, source: `content/preview/${fileName}` };
  }

  return payload;
}

await mkdir(outDir, { recursive: true });

try {
  await run();
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
}

if (failures.length > 0) {
  console.error("Capture run failed, no files were written:");

  for (const failure of failures) {
    console.error(`- ${failure}`);
  }

  process.exit(1);
}

for (const [fileName, payload] of captured) {
  await writeFile(resolve(outDir, fileName), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`captured ${fileName}`);
}

console.log(`\nCapture run complete against ${base}.`);
console.log("Next: npm run build && npm run check:structure, review the diff, commit preview/ and content/preview/.");
