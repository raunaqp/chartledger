import { loadFixtureExtraction } from "@/lib/extraction-fixture";
import { intakeGateResponse } from "@/lib/intake-guard";
import { ok, fail, body } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Loads the clearly labelled DEVELOPMENT FIXTURE extraction for a document.
 *
 * This is not AI output. No model is called. The resulting extraction is marked
 * `is_fixture` and can never be approved into the chart ledger — it exists only
 * so the review interface can be exercised without an Anthropic API key.
 */
export async function POST(req: Request) {
  const gate = intakeGateResponse();
  if (gate) return gate;

  try {
    const { documentId } = await body<{ documentId: string }>(req);
    if (!documentId) return fail(new Error("documentId is required."), 400);

    const result = await loadFixtureExtraction(documentId);
    return ok({
      extractionId: result.extraction.id,
      suggestions: result.suggestions.length,
      isFixture: true,
      message: `FIXTURE extraction ${result.extraction.id} written for ${documentId} with ${result.suggestions.length} suggestion(s). This is NOT AI output — it was assembled by string matching in extraction-fixture.ts and cannot be approved into the chart ledger.`,
    });
  } catch (err) {
    return fail(err, 400);
  }
}
