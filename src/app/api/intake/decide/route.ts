import { recordDecision, reviewState, type DecisionInput } from "@/lib/review";
import { outcomeSpec } from "@/lib/pricing";
import { intakeGateResponse } from "@/lib/intake-guard";
import { ok, fail, body } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTIONS = new Set(["accept", "reject", "edit", "comment"]);

/** Records one reviewer decision on one suggestion, with its audit trail. */
export async function POST(req: Request) {
  const gate = intakeGateResponse();
  if (gate) return gate;

  try {
    const input = await body<DecisionInput>(req);
    const suggestionId = Number(input.suggestionId);
    if (!Number.isFinite(suggestionId) || suggestionId <= 0) {
      return fail(new Error("A valid suggestionId is required."), 400);
    }
    if (!input.action || !ACTIONS.has(input.action)) {
      return fail(
        new Error("action must be one of accept, reject, edit or comment."),
        400,
      );
    }

    const updated = await recordDecision({
      suggestionId,
      action: input.action,
      reviewer: input.reviewer ?? "",
      comment: input.comment,
      code: input.code,
      description: input.description,
    });

    const state = await reviewState(updated.document_id);
    const spec = state ? outcomeSpec(state.proposedOutcome) : null;

    return ok({
      suggestion: updated,
      pending: state?.pendingCount ?? 0,
      proposedOutcome: state?.proposedOutcome ?? null,
      message: `${updated.final_code ?? updated.code} recorded as ${updated.decision}${
        spec
          ? ` · ${state?.pendingCount ?? 0} suggestion(s) still undecided · outcome would price as ${spec.label} ($${(spec.unitAmountCents / 100).toFixed(2)})`
          : ""
      }.`,
    });
  } catch (err) {
    return fail(err, 400);
  }
}
