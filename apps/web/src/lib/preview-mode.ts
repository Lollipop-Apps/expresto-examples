// Single source of truth for "this bundle is the committed static preview".
//
// Historically the check was `window.location.protocol === "file:"`, which
// only recognised the file:// opening. The AP9 acceptance allows serving
// preview/ over a plain static HTTP server as well, so the build mode is now
// the primary signal (vite build --mode preview) and file:// stays as a
// fallback for directly opening preview/index.html from disk.

export function isPreviewMode(): boolean {
  return import.meta.env.MODE === "preview" || window.location.protocol === "file:";
}
