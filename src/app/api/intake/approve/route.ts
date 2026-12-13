import { approveOutcome } from "@/lib/review";
import { outcomeSpec } from "@/lib/pricing";
import { intakeGateResponse } from "@/lib/intake-guard";
import { ok, fail, body } from "@/lib/api";
import type { Outcome } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Approves a reviewed chart into the existing chart ledger.
 *
 * Writes one `charts` row at the existing outcome rate and one `ai_approvals`
 * row whose primary key is the document id, so the same chart can never be
 * billed twice. No Stripe call is made here: the chart lands as
 * `billing_status = 'pending'`, and the operator-initiated usage sync is what
 * later submits the meter event, exactly as for any other chart.
 *
 * `dryRun` runs the identical code path inside a transaction that is rolled
 * back, so an approval can be previewed without touching the ledger.
 */
export async function POST(req: Request) {
  const gate = intakeGateResponse();
  if (gate) return gate;

  try {
    const input = await body<{
      documentId: string;
      reviewer: string;
      outcome?: Outcome;
      note?: string;
      dryRun?: boolean;
    }>(req);

    if (!input.documentId) return fail(new Error("documentId is required."), 400);

    const result = await approveOutcome({
      documentId: input.documentId,
      reviewer: input.reviewer ?? "",
      outcome: input.outcome,
      note: input.note,
      dryRun: Boolean(input.dryRun),
    });

    const spec = outcomeSpec(result.outcome);
    const money = `$${(result.billableCents / 100).toFixed(2)}`;

    const message = result.alreadyApproved
      ? `${input.documentId} was already approved as ${result.chartId} (${spec.label}, ${money}). No second chart was created and nothing was billed again.`
      : result.dryRun
        ? `Preview only — rolled back. This approval would create ${result.chartId} as ${spec.label} (${money}) with ${result.codes.length} code(s). Nothing was written.`
        : `${result.chartId} entered the chart ledger as ${spec.label} (${money}) with ${result.codes.length} code(s), billing status pending. No Stripe call was made — run "Sync usage to Stripe" when you want the meter event submitted.`;

    return ok({ ...result, message });
  } catch (err) {
    return fail(err, 400);
  }
}
