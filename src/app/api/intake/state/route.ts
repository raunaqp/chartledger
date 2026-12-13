import { listReviewEvents, reviewState } from "@/lib/review";
import { listExtractions } from "@/lib/extraction";
import { anthropicReport } from "@/lib/anthropic";
import { intakeGateResponse } from "@/lib/intake-guard";
import { ok, fail } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Read-only review state for one intake document. The document's stored bytes
 * and the Anthropic key are never included.
 */
export async function GET(req: Request) {
  const gate = intakeGateResponse();
  if (gate) return gate;

  try {
    const documentId = new URL(req.url).searchParams.get("documentId");
    if (!documentId) return fail(new Error("documentId is required."), 400);

    const state = await reviewState(documentId);
    if (!state) return fail(new Error(`No document found with id ${documentId}.`), 404);

    const [extractions, events] = await Promise.all([
      listExtractions(state.document.id),
      listReviewEvents(state.document.id),
    ]);

    const { content: _content, pdf_base64: _pdf, ...document } = state.document;

    return ok({
      anthropic: anthropicReport(),
      document,
      extraction: state.extraction
        ? {
            id: state.extraction.id,
            status: state.extraction.status,
            model: state.extraction.model,
            is_fixture: state.extraction.is_fixture,
            attempts: state.extraction.attempts,
            error: state.extraction.error,
            payload: state.extraction.payload,
          }
        : null,
      extractions: extractions.map((e) => ({
        id: e.id,
        status: e.status,
        model: e.model,
        is_fixture: e.is_fixture,
        attempts: e.attempts,
        error: e.error,
      })),
      suggestions: state.suggestions,
      counts: {
        pending: state.pendingCount,
        accepted: state.acceptedCount,
        rejected: state.rejectedCount,
        edited: state.editedCount,
        unverifiedAccepted: state.unverifiedAccepted,
        blockingGaps: state.blockingGaps,
        ambiguities: state.ambiguityCount,
      },
      proposedOutcome: state.proposedOutcome,
      outcomeReasons: state.outcomeReasons,
      blockers: state.blockers,
      approval: state.approval,
      reviewEvents: events,
    });
  } catch (err) {
    return fail(err, 500);
  }
}
