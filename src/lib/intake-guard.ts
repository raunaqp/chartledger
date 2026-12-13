import { NextResponse } from "next/server";
import { intakeEnabled } from "./intake-flag";

/**
 * Guard for intake API routes. Returns a 404 when the gate is closed, so a
 * disabled deployment is indistinguishable from one that never had the route.
 * Returns null when the request may proceed.
 */
export function intakeGateResponse(): NextResponse | null {
  if (intakeEnabled()) return null;
  return NextResponse.json(
    {
      ok: false,
      error:
        "AI Chart Intake is not enabled on this deployment. It is disabled in production by default.",
    },
    { status: 404 },
  );
}
