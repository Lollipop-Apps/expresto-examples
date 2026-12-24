import { StatusStrip } from "../../widgets/StatusStrip";
import { resolveDataSource } from "../../widgets/source-chip";
import type { FeaturePageProps } from "../page-types";

export function SecurityPage({ core, runtimeSnapshot, session }: FeaturePageProps) {
  return (
    <StatusStrip
      cards={[
        {
          label: "Login gate",
          note: "Static demo credentials unlock the initial login request.",
          value: "HTTP Basic Auth"
        },
        {
          label: "Issued token",
          note: `${session.expiresIn} validity window from the server-side demo config.`,
          value: session.tokenType
        },
        {
          label: "Validation source",
          note: "Session restoration always verifies the stored JWT before the app shell opens.",
          value: session.source
        },
        {
          label: "Protected feature calls",
          note: "JWT is reused for the EventBus trigger route as well.",
          value: core.runtime?.controllers.filter(route => route.security === "jwt").length ?? 0
        }
      ]}
      source={resolveDataSource(runtimeSnapshot)}
    />
  );
}
