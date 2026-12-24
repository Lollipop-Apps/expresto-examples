// apps/web/src/lib/registry-demo-runtime.ts - authenticated ops read.
// GET /__services is fail-closed: without the workspace JWT the framework
// answers 401. The page renders its table and its raw JSON body from this
// one response object, so both views are provably the same payload.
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

  return (await response.json()) as OpsServicesResponse;
}
