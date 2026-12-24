export async function runPluginScenario(
  kind: PluginScenarioKind,
  token: string
): Promise<PluginScenarioResult> {
  if (isPreviewMode()) {
    return {
      deliveredBy: "plugin:plugin-demo (preview simulation)",
      evidence: simulatePreviewScenario(kind),
      exitCode: 0,
      failure: null,
      ok: true,
      scenario: kind,
      simulated: true,
      signal: null
    };
  }

  const response = await fetch(`/api/plugins-demo/scenarios/${kind}`, {
    headers: { Authorization: `Bearer ${token}` },
    method: "POST"
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }
