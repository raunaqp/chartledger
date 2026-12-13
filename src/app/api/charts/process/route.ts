import { processCharts } from "@/lib/ledger";
import { ok, fail, body } from "@/lib/api";
import type { Outcome } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const { count, outcome } = await body<{ count: number; outcome: Outcome }>(req);
    const n = Math.max(1, Math.min(Number(count ?? 1), 50));
    const result = await processCharts(n, outcome ? { outcome } : {});
    const money = `$${(result.grossCents / 100).toFixed(2)}`;
    const message = result.meterFailures.length
      ? `${result.charts.length} chart(s) processed (${money} billable), but Stripe rejected ${result.meterFailures.length} meter event(s): ${result.meterFailures[0].error}. The charts are recorded as pending — use "Sync usage to Stripe" to retry.`
      : `${result.charts.length} chart(s) processed · ${money} billable · ${result.metered} Stripe meter event(s) accepted.`;
    return ok({
      charts: result.charts,
      metered: result.metered,
      grossCents: result.grossCents,
      meterFailures: result.meterFailures,
      message,
    });
  } catch (err) {
    return fail(err, 500);
  }
}
