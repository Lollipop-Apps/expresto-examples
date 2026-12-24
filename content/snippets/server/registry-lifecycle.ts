// apps/server/src/lib/registry-demo.ts - fail-closed lifecycle walk.
// The demo services register with dependsOn; the simulation drives the real
// status machine via setStatus (each call emits
// expresto-server.services.status.changed). A dependency that cannot reach
// ready blocks every dependent service before it is ever started - the
// documented fail-closed rule, visible as status "failed" plus a blockedBy
// marker and a failing health detail.
export function runRegistryStartupSimulation(
  services: ServiceRegistry,
  breakDependency: boolean
): RegistryDemoLastRun {
  const order = services.resolveStartupOrder();
  const blockedServices: string[] = [];

  for (const name of DEMO_NAMES) {
    const state = states.get(name)!;

    state.blockedBy = undefined;
    state.broken = breakDependency && name === "demoCache";

    // Reset to a fresh stopped baseline, then drive the real status machine.
    services.setStatus(name, "stopped");
    services.setStatus(name, "starting");
  }

  for (const name of DEMO_NAMES) {
    const state = states.get(name)!;

    if (state.broken) {
      services.setStatus(name, "failed");

      continue;
    }

    const failingDependency = DEPENDS_ON[name].find(dependency => {
      const dependencyState = states.get(dependency);

      return dependencyState?.broken || dependencyState?.blockedBy;
    });

    if (failingDependency) {
      // Fail-closed: the dependent is never started while its dependency
      // is broken; the block stays visible in status and health detail.
      state.blockedBy = failingDependency;
      blockedServices.push(name);
      services.setStatus(name, "failed");

      continue;
    }

    state.entries += 1;
    services.setStatus(name, "ready");
  }

  lastRun = {
    at: nowIso(),
    blockedServices,
    mode: breakDependency ? "broken-dependency" : "healthy",
    orderUsed: order
  };

  return lastRun;
}
