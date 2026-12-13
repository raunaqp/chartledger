import { auditCandidates } from "@/lib/audits";
import { ok, fail } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Helper for the e2e script: the best chart to fail for each scenario. */
export async function GET() {
  try {
    const candidates = await auditCandidates(50);
    const invoiced = candidates.find((c) => c.stripe_invoice_id);
    const pending = candidates.find(
      (c) => c.billing_status === "metered" || c.billing_status === "pending",
    );
    return ok({
      chartId: invoiced?.id ?? pending?.id ?? null,
      invoicedChartId: invoiced?.id ?? null,
      pendingChartId: pending?.id ?? null,
      count: candidates.length,
    });
  } catch (err) {
    return fail(err, 500);
  }
}
