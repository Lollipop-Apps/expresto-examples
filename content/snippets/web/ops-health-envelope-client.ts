// apps/web/src/lib/ops-console-runtime.ts - ops reads as HTTP envelopes.
// The cockpit never throws on non-2xx: the status code plus the raw body
// are the evidence the page explains (200 vs 503 readiness, 401 fail-closed
// when the Authorization header is omitted against ops.secure="jwt").
export async function loadOpsHealth(token: string, label: string, withAuth = true): Promise<OpsEnvelope> {
  if (isPreviewMode()) {
    return previewHealthEnvelope(label, withAuth);
  }

  const response = await fetch(`${API_ROOT}/__health`, {
    headers: withAuth ? { Authorization: `Bearer ${token}` } : {}
  });

  return parseEnvelope(response, label, withAuth);
}
