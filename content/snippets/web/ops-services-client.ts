export async function loadOpsServices(token: string): Promise<OpsServicesResponse> {
  if (isPreviewMode()) {
    return structuredClone(previewOpsServices) as OpsServicesResponse;
  }

  const response = await fetch("/api/__services", {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }
