import { syncPendingUsage } from "@/lib/ledger";
import { ok, fail } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST() {
  try {
    const result = await syncPendingUsage();
    const message =
      result.attempted === 0
        ? "No pending usage — every chart in this period is already recorded in Stripe."
        : result.failures.length
          ? `${result.sent}/${result.attempted} meter events accepted. Stripe rejected ${result.failures.length}: ${result.failures[0].error}`
          : `${result.sent}/${result.attempted} meter events accepted by Stripe.`;
    return ok({ result, message });
  } catch (err) {
    return fail(err, 500);
  }
}
