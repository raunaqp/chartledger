import "server-only";

/**
 * Server-side release gate for AI Chart Intake.
 *
 * Intake is an unauthenticated upload surface that spends Anthropic credit, so
 * it is **off in production unless deliberately switched on**:
 *
 *   development / test   enabled, unless INTAKE_ENABLED is explicitly "false"
 *   production           disabled, unless INTAKE_ENABLED is explicitly "true"
 *
 * `INTAKE_ENABLED` is read on the server only. It is never prefixed
 * NEXT_PUBLIC_, never sent to the browser, and is not a secret or a password —
 * it only decides whether the route exists at all. When the gate is closed the
 * pages and every intake API route answer 404, so a direct URL reveals no
 * upload or extraction interface.
 */

function flag(): boolean | null {
  const raw = process.env.INTAKE_ENABLED?.trim().toLowerCase();
  if (raw === undefined || raw === "") return null;
  if (["1", "true", "yes", "on"].includes(raw)) return true;
  if (["0", "false", "no", "off"].includes(raw)) return false;
  return null;
}

export function intakeEnabled(): boolean {
  const explicit = flag();
  if (explicit !== null) return explicit;
  return process.env.NODE_ENV !== "production";
}

export interface IntakeGateReport {
  enabled: boolean;
  nodeEnv: string;
  explicitlySet: boolean;
  reason: string;
}

export function intakeGateReport(): IntakeGateReport {
  const explicit = flag();
  const enabled = intakeEnabled();
  return {
    enabled,
    nodeEnv: process.env.NODE_ENV ?? "unknown",
    explicitlySet: explicit !== null,
    reason:
      explicit !== null
        ? `INTAKE_ENABLED is set to ${explicit ? "on" : "off"}.`
        : enabled
          ? "Not a production build, so intake is enabled by default."
          : "Production build with INTAKE_ENABLED unset, so intake is disabled by default.",
  };
}
