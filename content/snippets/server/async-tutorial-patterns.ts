// Async pitfalls tutorial: trap vs. safe pattern, as taught on the
// "Async Tutorial" page of this app. Each pair is a compact version of what
// the live demo routes and the framework runtime actually do.

// 1) The forgotten await: the pending promise serializes to {}.
//    TRAP
async function trapForgotAwait(req: { res: { json: (v: unknown) => void } }, res: { json: (v: unknown) => void }) {
  const tasks: unknown[] = [];
  loadTasks().then(list => tasks.push(...list)); // fire, never wait
  res.json({ tasks }); // always []
}
//    SAFE: await the work, let errors travel
async function safeForgotAwait(_req: unknown, res: { json: (v: unknown) => void }) {
  const tasks = await loadTasks();
  res.json({ tasks });
}

// 2) The Express 4 classic: a rejected async handler never reached the
//    error middleware and the request hung. Express 5 (expresto's runtime)
//    forwards the rejection automatically, so this answers 500 with the
//    structured envelope {error:{message,code},requestId} - see the live
//    route GET /api/demo/handler-styles/reject.
async function rejectsSafely(_req: unknown, _res: unknown): Promise<void> {
  await doAsyncWork();
  throw new Error("this rejection becomes a structured 500");
}

// 3) async as decoration: no await, no benefit, only a wrapper promise.
//    TRAP
async function trapDecorated(_req: unknown, res: { json: (v: unknown) => void }) {
  res.json({ pong: true }); // nothing to await here
}
//    SAFE: sync stays sync
function safeDecorated(_req: unknown, res: { json: (v: unknown) => void }): void {
  res.json({ pong: true });
}

// 4) Uncontrolled status codes: every throw becomes 500.
//    TRAP
async function trapWrongStatus(_req: unknown, _res: unknown): Promise<void> {
  throw new Error("task not found"); // client hears 500
}
//    SAFE: carry the status, the framework error handler honours it
class HttpErrorLike extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}
async function safeWrongStatus(_req: unknown, _res: unknown): Promise<void> {
  throw new HttpErrorLike(404, "task not found"); // client hears 404
}

// 5) The double response: answer, await, answer again.
//    TRAP
async function trapDoubleResponse(_req: unknown, res: { json: (v: unknown) => void }) {
  res.json({ first: true });
  const extra = await loadExtra();
  res.json({ extra }); // write-after-end in raw Node
}
//    SAFE: respond exactly once, after the last await
async function safeDoubleResponse(_req: unknown, res: { json: (v: unknown) => void }) {
  const extra = await loadExtra();
  res.json({ extra });
}

// 6) A throwing EventBus listener. In expresto every listener runs inside
//    a try/catch; failures are re-emitted as
//    "expresto-server.eventbus.listener_error" with {event, error, payload}.
eventBus.on("orders.created", async ({ id }: { id: string }) => {
  await auditService.record(id); // if this rejects: listener_error event, not a crash
});
eventBus.on("expresto-server.eventbus.listener_error", ({ event, error }: { event: string; error: Error }) => {
  console.error(`listener for ${event} failed:`, error.message);
});

// 7) await inside a loop: independent calls serialize, latency adds up.
//    TRAP
async function trapLoop(_req: unknown, _res: unknown) {
  const results: unknown[] = [];
  for (const id of ids) {
    results.push(await loadOne(id)); // N round trips, one after another
  }
  return results;
}
//    SAFE: concurrent for independent work
async function safeLoop(_req: unknown, _res: unknown) {
  return Promise.all(ids.map(id => loadOne(id)));
}

// Placeholder signatures so the tutorial file compiles as illustration.
declare const ids: string[];
declare const eventBus: { on(event: string, handler: (payload: never) => void | Promise<void>): void };
declare const auditService: { record(id: string): Promise<void> };
declare function loadTasks(): Promise<unknown[]>;
declare function loadExtra(): Promise<unknown>;
declare function loadOne(id: string): Promise<unknown>;
declare function doAsyncWork(): Promise<void>;
