// Excerpt of the Plugin System page client (apps/web/src/lib/plugin-demo-runtime.ts).
// The scenario buttons POST to the plugin's own JWT-protected routes; the
// server spawns the real scenario child process and returns its evidence.
// Preview mode answers with a deterministic twin of the same evidence shape.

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

  return (await response.json()) as PluginScenarioResult;
}
