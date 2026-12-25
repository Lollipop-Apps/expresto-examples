import type { SharedSnippetId } from "../snippets/snippet-registry";

const EXPRESTO_REPOSITORY_URL = "https://github.com/Lollipop-Apps/expresto-server";
const EXPRESTO_DOCS_BASE_URL = `${EXPRESTO_REPOSITORY_URL}/blob/main/docs`;
const EXPRESTO_README_URL = `${EXPRESTO_REPOSITORY_URL}/blob/main/README.md`;

export type DocumentationReferenceLink = {
  referenceLabel: string;
  referenceUrl: string;
};

export type AuthoredFeaturePageCodeExampleRef =
  | {
      type: "navigation-entry";
      description: string;
      emphasis: "current" | "variant";
      sourceLabel: string;
      title: string;
    }
  | {
      type: "shared-snippet";
      snippetId: SharedSnippetId;
    };

export type AuthoredFeaturePageDocumentationNote = DocumentationReferenceLink & {
  body: string;
  title: string;
};

export type AuthoredTutorialStep = {
  code?: string;
  handling: string;
  title: string;
  trap: string;
};

export type AuthoredTutorial = {
  intro: string;
  steps: AuthoredTutorialStep[];
};

export type AuthoredFeaturePageContent = {
  codeExamples: AuthoredFeaturePageCodeExampleRef[];
  demo: {
    bullets: string[];
    status: "implemented" | "planned";
    summary: string;
    title: string;
  };
  description: string;
  documentation: AuthoredFeaturePageDocumentationNote[];
  eyebrow: string;
  highlights: string[];
  intro: string;
  tutorial?: AuthoredTutorial;
};

function docsReference(label: string, docFileName: string): DocumentationReferenceLink {
  return {
    referenceLabel: label,
    referenceUrl: `${EXPRESTO_DOCS_BASE_URL}/${docFileName}`
  };
}

export function getReadmeDocumentationReference(
  label = "expresto-server README"
): DocumentationReferenceLink {
  return {
    referenceLabel: label,
    referenceUrl: EXPRESTO_README_URL
  };
}

export function getFeatureDocumentationReference(featureId: string): DocumentationReferenceLink {
  if (featureId === "bootstrap") {
    return docsReference("Configuration docs", "configuration.md");
  }

  if (featureId === "controllers") {
    return docsReference("Controllers docs", "controllers.md");
  }

  if (featureId === "async-tutorial") {
    return docsReference("Controllers docs: Sync vs. Async Handlers", "controllers.md");
  }

  if (featureId === "security") {
    return docsReference("Security docs", "security.md");
  }

  if (featureId === "lifecycle-hooks") {
    return docsReference("Lifecycle Hooks docs", "lifecycle-hooks.md");
  }

  if (featureId === "service-registry") {
    return docsReference("Service Registry docs", "service-registry.md");
  }

  if (featureId === "event-system") {
    return docsReference("Event System docs", "event-system.md");
  }

  if (featureId === "scheduler") {
    return docsReference("Scheduler docs", "scheduler.md");
  }

  if (featureId === "websocket") {
    return docsReference("WebSocket docs", "websocket.md");
  }

  if (featureId === "metrics") {
    return docsReference("Metrics docs", "metrics.md");
  }

  if (featureId === "plugin-system") {
    return docsReference("Plugin System docs", "plugin-system.md");
  }

  if (featureId === "public-api") {
    return docsReference("Public API docs", "public-api.md");
  }

  return getReadmeDocumentationReference("README / Framework overview");
}

export const featurePageContent: Record<string, AuthoredFeaturePageContent> = {
  overview: {
    eyebrow: "Workspace guide",
    intro: "Entry point for the authenticated framework workspace.",
    description:
      "The overview page introduces the secured example application and frames the rest of the feature pages around the documented expresto-server surface.",
    highlights: [
      "The selected feature is reflected inside the main content area instead of using isolated one-off panels.",
      "Desktop, tablet, and mobile layouts use the same content model with adapted navigation behavior.",
      "The application keeps one fixed visible title and one fixed browser title."
    ],
    demo: {
      status: "implemented",
      title: "Live workspace overview",
      summary:
        "The overview page uses the active session and feature registry to show the current implementation scope of the repository.",
      bullets: [
        "Feature cards summarize the current workspace coverage.",
        "The runtime mode badge switches between live runtime and repository preview.",
        "The selected feature can be deep-linked through the URL hash."
      ]
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "overview.protected-shell-rendering"
      }
    ],
    documentation: [
      {
        title: "Framework scope",
        body: "The README positions expresto-server as an Express-based framework for secured, observable APIs with controllers, hooks, metrics, schedulers, and optional WebSocket support.",
        ...getReadmeDocumentationReference("README / Framework scope")
      },
      {
        title: "Documented feature map",
        body: "The repository documentation links dedicated guides for configuration, controllers, security, hooks, services, the event system, scheduler, websocket, metrics, and the public API.",
        ...getReadmeDocumentationReference("README / Documentation index")
      }
    ]
  },
  bootstrap: {
    eyebrow: "Runtime bootstrap",
    intro: "Bootstrap, configuration loading, and static web delivery.",
    description:
      "This page connects the running server bootstrap with the frontend shell so users can inspect how the shared runtime is assembled before moving into deeper framework features.",
    highlights: [
      "The server reads JSON configuration and passes it into createServer().",
      "The React build is attached to the same runtime as the API endpoints.",
      "The preview build is generated separately for repository-only usage."
    ],
    demo: {
      status: "implemented",
      title: "Current bootstrap evidence",
      summary:
        "The runtime snapshot and delivery cards on this page reflect the current bootstrap implementation that is already serving the app.",
      bullets: [
        "Health endpoint confirms the runtime is reachable.",
        "Static asset delivery points to apps/web/dist.",
        "Preview mode mirrors the same information from committed preview data."
      ]
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "bootstrap.server-runtime"
      },
      {
        type: "shared-snippet",
        snippetId: "bootstrap.health-endpoint"
      }
    ],
    documentation: [
      {
        title: "Quick start runtime",
        body: "The quick-start path centers on createServer(...) and then starts listening explicitly on the returned Express app, which matches how this example runtime is assembled.",
        ...getReadmeDocumentationReference("README / Quick start")
      },
      {
        title: "Configuration shape",
        body: "The configuration guide documents host, port, contextRoot, controllersPath, auth, metrics, telemetry, scheduler, and websocket options that shape the runtime.",
        ...docsReference("Configuration docs", "configuration.md")
      }
    ]
  },
  controllers: {
    eyebrow: "Controller docs",
    intro: "Controller files define the route tree and security modes.",
    description:
      "The controllers page reads a runtime-backed route catalog so the workspace can show public, Basic, and JWT handlers side by side with their source files.",
    highlights: [
      "The route catalog is surfaced through a dedicated demo controller instead of static placeholder text.",
      "Security remains declared per handler through public, basic, or jwt route metadata.",
      "A live demo controller shows four handler authoring styles (inline arrow, named function, lambda const, class method reference) side by side, each route reporting the style that served it.",
      "The page ties the health, auth, and demo endpoints together as one concrete routing story."
    ],
    demo: {
      status: "implemented",
      title: "Runtime-backed controller catalog",
      summary:
        "The workspace loads the live controller catalog from the backend and shows the route tree with mixed security modes.",
      bullets: [
        "GET /api/system/health",
        "POST /api/auth/login",
        "GET /api/auth/session",
        "GET /api/demo/core-features",
        "GET /api/demo/handler-styles/:variant (inline, named, lambda, class)",
        "GET /api/demo/handler-styles/await (async handler awaiting healthAll)",
        "GET /api/demo/handler-styles/reject (async rejection, framework answers 500)",
        "GET /api/demo/security (lab snapshot)",
        "GET /api/demo/security/permitted (jwt, hook allows)",
        "GET /api/demo/security/forbidden (jwt, hook denies with 403)",
        "POST /api/demo/events/:presetId"
      ]
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "controllers.demo-controller"
      },
      {
        type: "shared-snippet",
        snippetId: "controllers.handler-styles"
      },
      {
        type: "shared-snippet",
        snippetId: "controllers.auth-controller"
      }
    ],
    documentation: [
      {
        title: "Controller contract",
        body: "The controllers guide documents the stable controller shape: route prefix, handler definitions, HTTP method, path, and handler-level security metadata.",
        ...docsReference("Controllers docs", "controllers.md")
      },
      {
        title: "Route security modes",
        body: "The security guide explains how public, Basic, and JWT handlers coexist in the same runtime, which is exactly what this page demonstrates through the current endpoints.",
        ...docsReference("Security docs", "security.md")
      }
    ]
  },
  "async-tutorial": {
    eyebrow: "Async guide",
    intro: "Seven async traps, why they bite, and what expresto does about each.",
    description:
      "Asynchronous JavaScript is fast to write and easy to get subtly wrong. This tutorial walks the classic Stolperfallen of Node request handling and pairs every trap with the expresto behavior or idiom that defuses it - several of them provable against the live demo routes on this very server.",
    highlights: [
      "Every claim on this page is proven live: GET /api/demo/handler-styles/reject answers the structured 500 envelope, GET /api/demo/handler-styles/await shows a handler that really awaits.",
      "expresto runs Express 5: rejected async handlers reach the framework error handler automatically, the Express 4 hang pattern cannot happen.",
      "The framework keeps its safety nets honest: EventBus listeners run in a try/catch, and a true unhandled rejection triggers a logged, controlled shutdown instead of a zombie process."
    ],
    demo: {
      status: "implemented",
      title: "Live proof routes",
      summary:
        "The handler-styles demo controller exposes the async paths described below as real, callable routes on this server.",
      bullets: [
        "GET /api/demo/handler-styles/await: async handler that awaits ServiceRegistry.healthAll() and reports awaited=true",
        "GET /api/demo/handler-styles/reject: async handler that rejects; the framework answers the structured 500 envelope {error:{message,code},requestId}",
        "GET /api/demo/handler-styles/class: sync handler by design, the contrast case for async-as-decoration",
        "Framework event expresto-server.eventbus.listener_error carries {event, error, payload} for failing listeners"
      ]
    },
    tutorial: {
      intro:
        "Work through the seven steps top to bottom; the code example below the walkthrough collects every trap/safe pair in one file.",
      steps: [
        {
          title: "1. The forgotten await",
          trap:
            "Calling an async function without await hands you a pending promise. res.json(pendingPromise) serializes to {}, and the real work resolves after the response is long gone - a whole class of 'it works, but the data is empty' bugs.",
          handling:
            "Await the work before responding. Anything that still slips through surfaces loudly instead of silently: expresto installs process-level unhandledRejection/uncaughtException handlers that log fatal and run a controlled shutdown with a timeout ceiling. Fail fast, no zombie serving stale answers."
        },
        {
          title: "2. The Express 4 classic: async throw bypasses the error handler",
          trap:
            "Under Express 4 a rejected handler promise never reached app.use(err, req, res, next). The request hung until timeout and the error went to the process - the single most infamous async trap in Express history.",
          handling:
            "expresto runs Express 5, which forwards rejected handler promises to the error middleware automatically. Prove it here: GET /api/demo/handler-styles/reject throws inside an async handler and answers the structured 500 envelope {error:{message,code},requestId}. No asyncHandler wrapper needed, and this app never adds one.",
          code: "router.get('/reject', async (_req, res) => {\n  throw new Error('becomes a structured 500');\n});"
        },
        {
          title: "3. async as decoration",
          trap:
            "Marking every handler async 'just in case' wraps each call in a needless promise and hides which routes actually do asynchronous work - the opposite of readable.",
          handling:
            "Rule: declare async only when you await. res.json() is fire-and-forget, so compute-and-respond handlers stay sync. Contrast on this server: /api/demo/handler-styles/class is sync by design, /api/demo/handler-styles/await awaits healthAll() for real."
        },
        {
          title: "4. Every error becomes a 500",
          trap:
            "throw new Error('not found') inside an async handler is honest about failing but dishonest about the status: the client always hears 500, monitoring always screams server fault.",
          handling:
            "The framework error handler honours error status: HttpError instances (or any error object carrying a numeric .status) keep their code all the way through the async chain. Throw HttpError(404, 'task not found') and the client hears 404.",
          code: "import { HttpError } from 'expresto-server';\n\nasync function complete(req, res) {\n  const task = await tasks.complete(id);\n  if (!task) throw new HttpError(404, 'task not found');\n  res.json({ task });\n}"
        },
        {
          title: "5. The double response after await",
          trap:
            "Respond, then await, then respond again: in raw Node that is ERR_STREAM_WRITE_AFTER_END, often surfacing far from the code that caused it.",
          handling:
            "Respond exactly once, after the last await. As a backstop the framework error handler checks res.headersSent before writing its envelope, so a late failure cannot corrupt an already-sent response."
        },
        {
          title: "6. A throwing EventBus listener kills the process",
          trap:
            "eventBus.emit() does not await your listener. An async listener that rejects produces an unhandled rejection - outside any request, invisible to the error handler, and in a bare Node process fatal.",
          handling:
            "expresto wraps every listener (sync or async) in a try/catch and re-emits failures as expresto-server.eventbus.listener_error with {event, error, payload}. Subscribe there to observe listener failures instead of inheriting them.",
          code: "eventBus.on('expresto-server.eventbus.listener_error', ({ event, error }) => {\n  logger.app.error(`listener for ${event} failed:`, error);\n});"
        },
        {
          title: "7. await inside a loop",
          trap:
            "for (const id of ids) await load(id) serializes independent calls: total latency becomes the sum, and one slow target blocks the whole request.",
          handling:
            "Use Promise.all (or allSettled) for independent work; keep sequential awaits only where order or isolation matters - healthAll() deliberately checks services one by one to keep reports deterministic. And work that is simply long belongs in a scheduler job, not on the request path."
        }
      ]
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "async-tutorial.patterns"
      }
    ],
    documentation: [
      {
        title: "Sync vs. Async in the contract",
        body: "The controllers guide pins the rule this tutorial teaches: handlers are sync by default, async only when they await, and Express 5 error forwarding removes the wrapper era for good.",
        ...docsReference("Controllers docs", "controllers.md")
      },
      {
        title: "EventBus error contract",
        body: "The event system guide documents listener behavior and the expresto-server.eventbus.listener_error channel for failing listeners.",
        ...docsReference("Event system docs", "event-system.md")
      }
    ]
  },
  security: {
    eyebrow: "Security docs",
    intro: "Live security hook pipeline, resource authorization, and the JWT session flow.",
    description:
      "This page is a working security lab: all four security pipeline hooks (beforeAuth, afterAuth, beforeAuthorize, afterAuthorize) are registered in the demo server and write a visible execution trace per request. A beforeAuthorize rule decides allow/deny for two demo resources, and every request closes with the framework's expresto-server.security.authorize decision event.",
    highlights: [
      "The pipeline runs beforeAuth -> authenticate -> afterAuth -> beforeAuthorize -> SECURITY -> afterAuthorize per matched request, and the trace below shows exactly that order.",
      "The forbidden demo resource is denied by the beforeAuthorize hook with 403 before the controller runs; the response status and the hook decision appear side by side.",
      "Auth attempts from this UI (valid and invalid tokens, and your own login) all show up in the trace, successful and rejected.",
      "The WebSocket handshake token sources (auth.token, query.token, Authorization header) are documented with the real client code, and the current live connection reports which source it used."
    ],
    demo: {
      status: "implemented",
      title: "Live hook pipeline trace",
      summary:
        "The four pipeline hooks plus the decision event are wired into the running server; the buttons trigger real requests and the trace records each stage execution and the final allowed/denied outcome.",
      bullets: [
        "Call permitted resource: full pipeline passes, controller answers 200",
        "Call forbidden resource: beforeAuthorize throws HttpError(403), decision event reports denied",
        "Session with valid/invalid token: auth succeeds or fails before the authorize stages",
        "Trace entries show stage, detail, timestamp, and the closing decision with status and error"
      ],
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "security.pipeline-hooks"
      },
      {
        type: "shared-snippet",
        snippetId: "security.decision-trace"
      },
      {
        type: "shared-snippet",
        snippetId: "security.demo-routes"
      },
      {
        type: "shared-snippet",
        snippetId: "security.jwt-creation"
      },
      {
        type: "shared-snippet",
        snippetId: "websocket.token-source-detection"
      },
      {
        type: "shared-snippet",
        snippetId: "security.verify-session"
      }
    ],
    documentation: [
      {
        title: "Security hook pipeline",
        body: "The security guide documents the fixed hook pipeline, the blocking semantics (HttpError status becomes the response status), and the expresto-server.security.authorize decision event that this page visualizes.",
        ...docsReference("Security docs", "security.md")
      },
      {
        title: "Lifecycle hook stages",
        body: "The lifecycle guide explains when beforeAuth, afterAuth, beforeAuthorize, and afterAuthorize run, their fail-closed behavior, and the HookContext fields (request and response on security stages).",
        ...docsReference("Lifecycle Hooks docs", "lifecycle-hooks.md")
      },
      {
        title: "WebSocket token sources",
        body: "The websocket guide defines the handshake token precedence (auth.token, then query.token, then the Authorization header) that the token source cards on this page demonstrate with the real client.",
        ...docsReference("WebSocket docs", "websocket.md")
      }
    ]
  },
  "lifecycle-hooks": {
    eyebrow: "Lifecycle docs",
    intro: "Lifecycle hook registration, ordering, and request-aware security interception.",
    description:
      "The lifecycle hooks page exposes the registered hook set and a recorded runtime trace so startup, middleware, and secure-request phases are visible in one place.",
    highlights: [
      "The runtime registers initialize, startup, preInit, postInit, and security hooks through the shared HookManager.",
      "Hook execution is recorded so the page can show actual ordering instead of a static checklist.",
      "The security hook becomes visible through the protected session and EventBus requests in the workspace."
    ],
    demo: {
      status: "implemented",
      title: "Recorded hook execution",
      summary:
        "The page loads the current hook trace from the runtime endpoint and keeps the registered hook list aligned with the running server.",
      bullets: [
        "Shared HookManager registration in the server runtime",
        "Recorded initialize, startup, preInit, and postInit execution",
        "Security hook trace entries triggered by protected requests"
      ]
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "hooks.registration"
      }
    ],
    documentation: [
      {
        title: "Lifecycle phases",
        body: "The lifecycle guide documents initialize, startup, middleware, post-initialization, shutdown, and security hooks as the supported extension points around the runtime.",
        ...docsReference("Lifecycle Hooks docs", "lifecycle-hooks.md")
      },
      {
        title: "Hook context",
        body: "The framework contracts describe the hook context shape, including config, logger, eventBus, services, and request when a hook runs during request processing.",
        ...docsReference("Framework Contracts docs", "framework-contracts.md")
      }
    ]
  },
  "service-registry": {
    eyebrow: "Service registry docs",
    intro: "Services registered during startup, a live lifecycle simulation, and the authenticated ops view.",
    description:
      "The Service Registry page shows the registered services plus a lifecycle section that drives the real status machine: dependsOn ordering, the fail-closed rule for broken dependencies, status.changed events, healthAll reports, and the authenticated GET /__services response rendered side by side with its raw body.",
    highlights: [
      "The startup hook registers concrete in-memory services in the framework ServiceRegistry.",
      "The lifecycle simulation drives setStatus on the real registry; every transition emits expresto-server.services.status.changed.",
      "A broken dependency blocks its dependents fail-closed: they are never started and the block stays visible in status and health.",
      "GET /__services is read with the workspace JWT; the table and the raw JSON on this page come from the very same response object."
    ],
    demo: {
      status: "implemented",
      title: "Lifecycle simulation and ops view",
      summary:
        "Run the startup (healthy or with a broken dependency) or the shutdown path and watch the status table, the healthAll report, and the status event log update without a reload.",
      bullets: [
        "demoConfigStore -> demoCache -> demoSearchIndex, chained via dependsOn",
        "Fail-closed run: demoCache fails, demoSearchIndex is blocked and never started",
        "healthAll() shown as a live table including not-started services",
        "The ops /__services panel proves the fail-closed auth (401 without token)"
      ]
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "services.registry"
      },
      {
        type: "shared-snippet",
        snippetId: "services.lifecycle-simulation"
      },
      {
        type: "shared-snippet",
        snippetId: "services.ops-services-client"
      }
    ],
    documentation: [
      {
        title: "Service registry behavior",
        body: "The service registry guide documents registration, lookup, listing, replacement, removal, and graceful shutdown expectations for shared runtime services.",
        ...docsReference("Service Registry docs", "service-registry.md")
      },
      {
        title: "Supported public surface",
        body: "The public API documentation names ServiceRegistry as part of the supported framework extension surface, which is why this page focuses on real registered services instead of placeholder data.",
        ...docsReference("Public API docs", "public-api.md")
      }
    ]
  },
  "event-system": {
    eyebrow: "Event system docs",
    intro: "Framework events and EventBus-triggered UI updates.",
    description:
      "The Event System page triggers predefined backend presets that emit EventBus messages and deliver them into the visible text field over the live Socket.IO bridge.",
    highlights: [
      "Buttons in the UI call a JWT-protected controller endpoint.",
      "The backend emits a typed EventBus message and the runtime listener updates the message-board service.",
      "The Socket.IO bridge relays each message into this page without a page reload.",
      "Preview mode mirrors the same interaction model with committed local data."
    ],
    demo: {
      status: "implemented",
      title: "Protected EventBus interaction",
      summary:
        "The page uses a real backend flow: protected preset trigger, EventBus emission, Socket.IO relay, visible message update, and recent event history.",
      bullets: [
        "Buttons for Greeting, Warning, and Info",
        "Backend event emission via the demo EventBus flow",
        "UI text field updated from the Socket.IO-relayed message"
      ]
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "event-system.emitter"
      },
      {
        type: "shared-snippet",
        snippetId: "contracts.event-bus-demo"
      }
    ],
    documentation: [
      {
        title: "EventBus model",
        body: "The event-system guide documents the EventBus as the framework primitive for application events and listener-driven workflows, which matches the current message-board interaction.",
        ...docsReference("Event System docs", "event-system.md")
      },
      {
        title: "Supported event helpers",
        body: "The public API documentation lists EventBus and createEventPayload among the supported primitives, which is the contract behind the emitted demo messages.",
        ...docsReference("Public API docs", "public-api.md")
      }
    ]
  },
  scheduler: {
    eyebrow: "Scheduler docs",
    intro: "Recurring jobs, reliability under arm, and the job context facets.",
    description:
      "The scheduler page runs four jobs on second-level crons: the clock baseline plus a reliability lab. Arming flakyDemo lets the framework scheduler demonstrate per-attempt timeout, retry with exponential backoff, and the exhausted error; arming slowDemo makes cron triggers collide with the per-job reentrancy guard. Every event lands in one live log on this page.",
    highlights: [
      "flakyDemo carries timeout 2000ms, retry 2, exponential backoff 1000ms base / 4000ms cap - exactly the documented configuration shape.",
      "job.retry entries show the growing delayMs (1000, 2000) and the cause; the final job.error reports exhausted=true with the attempt count.",
      "slowDemo armed to 9s against its 2s cron produces job.skipped with reason=running for every colliding trigger.",
      "contextDemo proves all three context facets: ctx.logger (ops log tail probe), ctx.config (read inside the job), ctx.eventBus (the received emission)."
    ],
    demo: {
      status: "implemented",
      title: "Reliability lab with live event log",
      summary:
        "Arm the next run through the buttons; the live log below fills with scheduler.job.timeout, job.retry, job.error, and job.skipped entries - timestamped, with the payload core, over the Socket.IO bridge and the polling snapshot.",
      bullets: [
        "Arm modes apply to exactly one full run (1 first attempt + the retry budget), then disarm themselves",
        "The framework owns timeout, retry, backoff, and the guard; the demo only shapes job bodies",
        "Every entry carries its transport label: websocket for live relay, polling for the snapshot",
        "The ctx.logger facet is verified through the JWT-protected GET /__logs tail"
      ]
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "scheduler.reliability-config"
      },
      {
        type: "shared-snippet",
        snippetId: "scheduler.flaky-job"
      },
      {
        type: "shared-snippet",
        snippetId: "scheduler.slow-job"
      },
      {
        type: "shared-snippet",
        snippetId: "scheduler.context-job"
      },
      {
        type: "shared-snippet",
        snippetId: "scheduler.reliability-lib"
      },
      {
        type: "shared-snippet",
        snippetId: "scheduler.clock-job"
      },
      {
        type: "shared-snippet",
        snippetId: "contracts.scheduler-clock-tick"
      }
    ],
    documentation: [
      {
        title: "Scheduler responsibilities",
        body: "The scheduler guide documents attached and standalone job execution, job configuration, and runtime context for recurring background work.",
        ...docsReference("Scheduler docs", "scheduler.md")
      },
      {
        title: "Event-driven output",
        body: "The event-system guide matters here because the scheduler job emits a typed backend event that the transport feed can reuse immediately.",
        ...docsReference("Event System docs", "event-system.md")
      }
    ]
  },
  metrics: {
    eyebrow: "Metrics docs",
    intro:
      "Prometheus metrics plus a live mini ops console: the framework ops endpoints are operable from this page.",
    description:
      "The page pairs the Prometheus preview with an Ops surface over the untouched /api/__* endpoints (workspace JWT, fail-closed): /__health with a demo readiness toggle that flips 200 to 503 through explicit HealthContributors, /__services and /__routes inventories, the redacted /__config, an interactive /__loglevel GET+PUT roundtrip with auto-restore, and the parsed /__metrics table with auto-refresh. A Request trace section demonstrates structured logging: sanitized x-request-id echo plus the completion log line with requestId and duration.",
    highlights: [
      "ops.enabled=true with ops.secure=\"jwt\": every ops route answers 401 without the workspace JWT; since framework 1.4.0 (E7, ADR-019) that includes the /__metrics exposition mounted outside the contextRoot.",
      "Two demo HealthContributors (addHealthContributor) make readiness operable: fail turns /__health into 503 while liveness.alive stays true; hang proves the per-contributor timeout (ADR-017).",
      "Redaction is visible, not promised: /__health and /__services never serialize service instances, /__config masks secret|password|token|key and all auth.basic.users values.",
      "/__loglevel PUT switches the runtime to debug, the trace probe's DEBUG line lands in the application log tail, and the auto-restore button puts the baseline level back.",
      "x-request-id is sanitized (allowlist + 200-char cap, UUID fallback) and echoed as a response header; the structured completion line carries requestId + duration."
    ],
    demo: {
      status: "implemented",
      title: "Ops console cockpit",
      summary:
        "The ops surface section reads health, services, routes and config live with the workspace JWT, the readiness lab flips health from 200 to 503 and back, the loglevel controller proves runtime level changes against the real log tail, and the request trace widget shows raw versus sanitized request ids end to end.",
      bullets: [
        "GET /__health envelope log with liveness vs readiness before/after each toggle",
        "Authenticated /__services, /__routes, /__config (redacted) tables and JSON",
        "Interactive /__loglevel GET+PUT with auto-restore baseline button",
        "Parsed /__metrics table (http_requests_total, process_* and nodejs_* collectors) with 5s auto-refresh",
        "Request-id probe: custom, unsafe, overlong and missing variants with echoed header and structured log lines"
      ]
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "live-demo.runtime-loader"
      },
      {
        type: "shared-snippet",
        snippetId: "metrics.health-contributors"
      },
      {
        type: "shared-snippet",
        snippetId: "metrics.ops-envelope-client"
      },
      {
        type: "shared-snippet",
        snippetId: "metrics.trace-handler"
      },
      {
        type: "shared-snippet",
        snippetId: "metrics.request-trace-client"
      }
    ],
    documentation: [
      {
        title: "Ops endpoints guide",
        body: "The operations guide documents the whole ops surface this cockpit drives: the liveness/readiness split with 503 on failed dependencies, the fail-closed auth policy (enabled/secure=jwt), the runtime /__loglevel semantics, and the redaction rules that keep service instances and secrets out of the responses.",
        ...docsReference("Ops endpoints docs", "operations.md")
      },
      {
        title: "Prometheus endpoint",
        body: "The metrics guide documents the built-in Prometheus export endpoint and the runtime metrics that expresto-server keeps for requests, services, and route registration.",
        ...docsReference("Metrics docs", "metrics.md")
      },
      {
        title: "Configuration switch",
        body: "The configuration guide explains how metrics are enabled and how the endpoint path can be customized, which is reflected directly by the runtime snapshot on this page.",
        ...docsReference("Configuration docs", "configuration.md")
      }
    ]
  },
  "plugin-system": {
    eyebrow: "Plugin system docs",
    intro: "A genuine in-process plugin, its live lifecycle, and the documented rollback contract.",
    description:
      "The demo runtime loads a real plugin through the plugins array in middleware.config.json: its setup completes before LifecycleHook.INITIALIZE, it registers a service, mounts GET /api/plugins-demo/, subscribes to the expresto-server.security.authorize decision event, and returns a rollback cleanup. The page shows the live lifecycle trace, triggers lab decisions the plugin witnesses on the Security page, and runs two scenarios against real child processes: a broken-plugin startup with full rollback evidence, and a graceful shutdown that deactivates the plugin for real. Clustering stays a documentation card because websocket.enabled and cluster.enabled exclude each other at startup.",
    highlights: [
      "Load timing is observable, not asserted: a first-occurrence boot ledger captured at record time shows setup, the setup-time registrations, then INITIALIZE, then STARTUP in one boot order readout - it stays visible even after the live trace ring has rotated over to witness traffic.",
      "The plugin's three effects are visible on the existing pages: GET /api/plugins-demo/ in the route catalog (source plugin:plugin-demo), pluginDemoWitness in the Service Registry and GET /__services, and a pluginWitness stage on every Security lab trace closed by the decision event.",
      "The rollback scenario boots a real createServer() with [plugin-demo, broken-demo] and proves the contract: startup aborts, cleanup runs in reverse plugin order, plugin services and EventBus subscriptions are removed, nothing activates, and the port is never bound.",
      "The graceful scenario is the live deactivation proof: a worker runtime with the plugin answers HTTP, receives SIGTERM, and streams SHUTDOWN hook plus service shutdown before exiting 0 - the returned cleanup correctly does NOT run there (it is the rollback path only).",
      "Clustering is documented, not faked: cluster.enabled with websocket.enabled is rejected at startup per clustering.md, and createServer() never forks workers on its own - a single-process demo runtime cannot honestly show multi-process behavior on one port."
    ],
    demo: {
      status: "implemented",
      title: "Live plugin lifecycle with scenario evidence",
      summary:
        "Trigger lab decisions to watch the plugin witness the decision event, then run the rollback or graceful-shutdown scenario - each spawns a real child process against the installed framework and returns its check-by-check evidence.",
      bullets: [
        "Lab decision buttons create real authorize events the plugin subscription witnesses",
        "Rollback scenario: 8 evidence checks against the failed startup (logs, registry, subscriptions, port)",
        "Graceful scenario: register -> activate -> deactivate trace streamed from a worker that SIGTERMs itself",
        "The plugin service appears in the registry with its health() detail line updating from the witness counter"
      ]
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "plugins.config-block"
      },
      {
        type: "shared-snippet",
        snippetId: "plugins.demo-plugin"
      },
      {
        type: "shared-snippet",
        snippetId: "plugins.rollback-scenario"
      },
      {
        type: "shared-snippet",
        snippetId: "plugins.scenario-client"
      },
      {
        type: "shared-snippet",
        snippetId: "contracts.clustering-config"
      }
    ],
    documentation: [
      {
        title: "Plugin system contract",
        body: "The plugin guide documents the supported scope (config.plugins, ordered loading before INITIALIZE, the plugin context members, the simple controller contract, and the reverse-order rollback rules) that this page demonstrates with a real loaded plugin.",
        ...docsReference("Plugin System docs", "plugin-system.md")
      },
      {
        title: "Clustering boundary",
        body: "The clustering guide's WebSocket Rule is the hard boundary this card documents: websocket.enabled together with cluster.enabled is rejected at startup; clustering is entered through the packaged CLI bootstrap, not through createServer(). The demo runtime keeps WebSockets, so clustering stays a documentation card.",
        ...docsReference("Clustering docs", "clustering.md")
      },
      {
        title: "Decision event source",
        body: "The security guide defines the expresto-server.security.authorize decision event the plugin subscribes to; the Security page renders the plugin's witness reaction as an extra stage on the same trace.",
        ...docsReference("Security docs", "security.md")
      }
    ]
  },
  websocket: {
    eyebrow: "WebSocket docs",
    intro: "Protected real-time delivery plus a live websocket.rateLimit demo.",
    description:
      "The WebSocket page shows the live Socket.IO bridge (scheduler ticks and EventBus messages over runtime.getSocketServer()) and a working rate-limiting demo: the runtime configures websocket.rateLimit with a low message budget, the flood button crosses it, and the expresto-server.websocket.ratelimited event plus the configured action show up in the feed and the server log.",
    highlights: [
      "The JWT from the security flow is the socket handshake credential (precedence: auth.token, query.token, Authorization header).",
      "The bridge uses only the public runtime.getSocketServer() accessor after listen, and detaches its EventBus listeners again on shutdown.",
      "Rate limiting is enforced strictly after successful handshake authentication (ADR-015), so it never precedes or weakens a security decision.",
      "The flood button sends more messages than maxMessagesPerSocket inside one window; the violating message is never relayed and the ratelimited event is edge-triggered once per window.",
      "Rejected handshakes (missing_token / invalid_token) are counted separately from rate-limit policy events and runtime-stage errors."
    ],
    demo: {
      status: "implemented",
      title: "Live socket transport with rate limiting",
      summary:
        "Scheduler ticks and EventBus presets reach this feed in real time over the JWT-protected shared Socket.IO server; the flood button demonstrates the message-scope limit with the configured disconnect action.",
      bullets: [
        "Connection state indicator with reconnect after a new login or token change",
        "Flood button crosses maxMessagesPerSocket and shows the ratelimited event plus the server-side disconnect",
        "Handshake token source reported from the real last connection",
        "Missing or invalid tokens fail the handshake (missing_token / invalid_token), counted per stage"
      ]
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "websocket.rate-limit-config"
      },
      {
        type: "shared-snippet",
        snippetId: "websocket.flood-client"
      },
      {
        type: "shared-snippet",
        snippetId: "websocket.token-source-detection"
      },
      {
        type: "shared-snippet",
        snippetId: "live-demo.socket-bridge"
      },
      {
        type: "shared-snippet",
        snippetId: "live-demo.socket-client"
      },
      {
        type: "shared-snippet",
        snippetId: "contracts.live-demo-message"
      }
    ],
    documentation: [
      {
        title: "Socket runtime",
        body: "The websocket guide documents the shared HTTP server integration, Socket.IO path, and protected transport behavior that this page implements with its bridge.",
        ...docsReference("WebSocket docs", "websocket.md")
      },
      {
        title: "Rate limiting semantics",
        body: "The rate limiting section documents windowMs, maxMessagesPerSocket, maxConnectionsPerIp, the disconnect/drop actions, and the edge-triggered expresto-server.websocket.ratelimited event demonstrated by the flood button.",
        ...docsReference("WebSocket docs", "websocket.md")
      },
      {
        title: "Protected transport",
        body: "The security guide matters here because the current JWT flow is the credential model that protects the socket handshake end to end.",
        ...docsReference("Security docs", "security.md")
      }
    ]
  },
  "public-api": {
    eyebrow: "Reference",
    intro: "The supported expresto-server package surface, versioned as of 1.4.0.",
    description:
      "The reference page groups every documented package-root export the way public-api.md does (bootstrap, hooks, events, services, plugins, errors, JWT, logging/request-context, config and authoring types), marks each name stable, runtime contract, or artifact-only, and grounds every authoring pattern in a snippet from this repository's real implementation.",
    highlights: [
      "Every entry was cross-checked against the installed npm artifact's export list, not against memory: the doc rule is that anything not in the stable list is internal.",
      "initConfig is stable now: the F2 fix made it an artifact export of the installed 1.4.0 package, and the doc's stable list was completed on 2026-12-24 to name it, so the page shows the stable badge.",
      "What changed since 1.0.0-beta reads as release notes: WebSocket accessor (1.0.0-beta.1), plugins and clustering (1.1.0-beta line), scheduler reliability, registry lifecycle, security hooks, WebSocket rate limiting, and structured logging (1.4.0-beta).",
      "The ops endpoints and the plugin witness are documented by reference to the Metrics & Observability and Plugin System pages instead of being duplicated here.",
      "The page is fully static, so live and preview mode render the identical reference surface."
    ],
    demo: {
      status: "implemented",
      title: "Static reference surface",
      summary:
        "Grouped export tables with per-entry status badges, a release-delta table since 1.0.0-beta, and three honest boundary cards (ops by reference, plugin surface by reference, the websocket-plus-cluster startup rejection).",
      bullets: [
        "Nine groups mirroring the public-api.md section order, each entry carrying its doc anchor",
        "Stable versus runtime-contract versus artifact-only marking per name",
        "Authoring snippets for controller, scheduler job, lifecycle hook, registered service, and plugin - every file path resolves to a real file in apps/server/src/",
        "No fetches: the page renders identically in live and preview mode"
      ]
    },
    codeExamples: [
      {
        type: "shared-snippet",
        snippetId: "public-api.controller-file"
      },
      {
        type: "shared-snippet",
        snippetId: "public-api.job-file"
      },
      {
        type: "shared-snippet",
        snippetId: "hooks.registration"
      },
      {
        type: "shared-snippet",
        snippetId: "services.registry"
      },
      {
        type: "shared-snippet",
        snippetId: "plugins.demo-plugin"
      }
    ],
    documentation: [
      {
        title: "The stable v1.x surface",
        body: "public-api.md defines the supported package entrypoints and states the rule this page follows: anything not listed there is internal and importing it is unsupported in v1.x.",
        ...docsReference("Public API docs", "public-api.md")
      },
      {
        title: "Release history",
        body: "releases.md carries the per-version feature sets behind the What-changed-since-1.0.0-beta table, including the 1.4.0-beta publish on 2026-12-23 that first made Packages 5 and 6 installable and its promotion to stable 1.4.0 on 2026-12-24.",
        ...docsReference("Release notes docs", "releases.md")
      },
      {
        title: "Compatibility rules",
        body: "The versioning policy governs which of these exports may change: additive within v1.x only, with removals reserved for a major release.",
        ...docsReference("Versioning policy docs", "versioning-policy.md")
      }
    ]
  }
};
