import { runExtraction } from "@/lib/extraction";
import { anthropicReport } from "@/lib/anthropic";
import { intakeGateResponse } from "@/lib/intake-guard";
import { ok, fail, body } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Runs AI extraction for one ingested document.
 *
 * Refuses outright when `ANTHROPIC_API_KEY` is absent. A successful extraction
 * bills nothing — only reviewer approval reaches the chart ledger.
 */
export async function POST(req: Request) {
  const gate = intakeGateResponse();
  if (gate) return gate;

  try {
    const { documentId } = await body<{ documentId: string }>(req);
    if (!documentId) return fail(new Error("documentId is required."), 400);

    const report = anthropicReport();
    if (!report.keyPresent) {
      return fail(
        new Error(
          "ANTHROPIC_API_KEY is not configured on this deployment, so ChartLedger cannot run AI extraction. It refuses rather than showing invented results.",
        ),
        503,
      );
    }

    const result = await runExtraction(documentId);
    const gaps = result.extraction.payload?.documentation_gaps.length ?? 0;
    const ambiguities = result.extraction.payload?.ambiguities.length ?? 0;

    return ok({
      extractionId: result.extraction.id,
      model: result.extraction.model,
      attempts: result.extraction.attempts,
      suggestions: result.suggestions.length,
      verified: result.verifiedCount,
      unverified: result.unverifiedCount,
      dropped: result.dropped,
      message: `Extraction ${result.extraction.id} succeeded on ${result.extraction.model} in ${result.extraction.attempts} attempt(s) · ${result.suggestions.length} ICD-10-CM suggestion(s), ${result.verifiedCount} with evidence matched to the document · ${gaps} documentation gap(s), ${ambiguities} ambiguity/ambiguities. Nothing billed — a reviewer must approve the outcome.`,
    });
  } catch (err) {
    return fail(err, 502);
  }
}
