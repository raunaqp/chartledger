import { envReport } from "@/lib/env";
import { storedStripeConfig } from "@/lib/stripe-setup";
import { ok, fail } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return ok({ env: envReport(), config: await storedStripeConfig() });
  } catch (err) {
    return fail(err, 500);
  }
}
