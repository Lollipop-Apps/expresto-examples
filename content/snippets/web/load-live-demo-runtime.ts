export async function loadLiveDemoRuntime(): Promise<LiveDemoRuntime> {
  if (isPreviewMode()) {
    return structuredClone(previewLiveDemoRuntime) as LiveDemoRuntime;
  }

  const response = await fetch("/api/demo/live-demo");

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }
