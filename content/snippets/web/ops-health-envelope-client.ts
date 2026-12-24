export async function loadOpsHealth(token: string, label: string, withAuth = true): Promise<OpsEnvelope> {
  if (isPreviewMode()) {
    return previewHealthEnvelope(label, withAuth);
  }

  const response = await fetch(`${API_ROOT}/__health`, {
    headers: withAuth ? { Authorization: `Bearer ${token}` } : {}
  });

  return parseEnvelope(response, label, withAuth);
}
