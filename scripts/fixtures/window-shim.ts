// Browser shim, imported first by the SSR entry: the shell hooks read
// window.location/localStorage during render; effects (fetch, sockets)
// never run under renderToString.
//
// Preview-mode handshake (t_591d447c): the smoke build in
// scripts/smoke-public-api.mjs rewrites every `import.meta.env` to the
// global `__SMOKE_ENV__` via esbuild define, because Vite guarantees that
// `import.meta.env` exists in every real build and the smoke bundles the
// same sources. This shim is the other half of that handshake: it creates
// the mutable global and exposes setRenderMode(), so the fixture can render
// the same component once as LIVE (vite production build served over http)
// and once as PREVIEW (vite build --mode preview opened from disk, file://),
// flipping both signals isPreviewMode() reads: MODE and location.protocol.

interface SmokeEnv {
  MODE: string;
}

declare global {
  // eslint-disable-next-line no-var
  var __SMOKE_ENV__: SmokeEnv;
}

const shim = {
  localStorage: {
    getItem: () => null,
    removeItem: () => {},
    setItem: () => {}
  },
  location: { hash: "#public-api", protocol: "http:" }
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).window = shim;

// Mirrors the esbuild define key "import.meta.env" -> "__SMOKE_ENV__" in
// scripts/smoke-public-api.mjs. Start in live mode; the fixture switches
// explicitly before each render.
globalThis.__SMOKE_ENV__ = { MODE: "production" };

export type SmokeRenderMode = "live" | "preview";

export function setRenderMode(mode: SmokeRenderMode): void {
  // live: MODE=production + http: -> isPreviewMode() is false
  // preview: MODE=preview + file: -> isPreviewMode() is true
  // (both signals on, like the committed preview/ artifact opened from disk)
  globalThis.__SMOKE_ENV__.MODE = mode === "preview" ? "preview" : "production";
  shim.location.protocol = mode === "preview" ? "file:" : "http:";
}

export {};
