import type { PoolClient } from "pg";
import { transaction, getConfig } from "./db";
import { OUTCOMES, outcomeSpec } from "./pricing";
import { aiOne, aiQuery, ensureAiSchema, getDocument } from "./intake";
import { isIcd10cmShaped, latestExtraction, listSuggestions } from "./extraction";
import type {
  ApprovalRecord,
  ChartDocument,
  ClinicalExtraction,
  ExtractionRecord,
  Outcome,
  ReviewEvent,
  SuggestionRecord,
} from "./types";

/**
 * Human review and the one gate into the chart ledger.
 *
 * Nothing in this module calls Stripe. An approved outcome is written to
 * `charts` as `billing_status = 'pending'` / `meter_event_status = 'not_sent'`,
 * exactly as the rest of ChartLedger does: the ledger is written first, and
 * Stripe is reached only by the existing, operator-initiated usage sync.
 */

/** The delivery partner an AI-assisted, reviewer-approved chart is booked to. */
export const AI_VENDOR = {
  id: "VND-AI-00",
  name: "ChartLedger AI Intake (review-gated)",
  city: "AI-assisted · human reviewed",
  coders: 0,
};

/* ----------------------------------------------------- audit trail */

async function logReview(
  documentId: string,
  event: {
    extractionId?: number | null;
    suggestionId?: number | null;
    action: ReviewEvent["action"];
    reviewer: string;
    comment?: string | null;
    before?: unknown;
    after?: unknown;
  },
  client?: PoolClient,
): Promise<void> {
  const sql = `insert into ai_reviews (
      document_id, extraction_id, suggestion_id, action, reviewer, comment, before, after
    ) values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb)`;
  const params = [
    documentId,
    event.extractionId ?? null,
    event.suggestionId ?? null,
    event.action,
    event.reviewer,
    event.comment ?? null,
    event.before === undefined ? null : JSON.stringify(event.before),
    event.after === undefined ? null : JSON.stringify(event.after),
  ];
  if (client) await client.query(sql, params);
  else await aiQuery(sql, params);
}

export async function listReviewEvents(documentId: string): Promise<ReviewEvent[]> {
  return aiQuery<ReviewEvent>(
    "select * from ai_reviews where document_id = $1 order by created_at, id",
    [documentId],
  );
}

/* ------------------------------------------------ reviewer decisions */

export interface DecisionInput {
  suggestionId: number;
  action: "accept" | "reject" | "edit" | "comment";
  reviewer: string;
  comment?: string;
  code?: string;
  description?: string;
}

function cleanReviewer(reviewer: string | undefined): string {
  const name = (reviewer ?? "").trim();
  if (name.length < 2) {
    throw new Error(
      "A reviewer name is required — every decision is kept as an audit trail against a named reviewer.",
    );
  }
  return name.slice(0, 120);
}

/**
 * Records one reviewer decision on one suggestion and keeps the before/after
 * state. Accepting a suggestion whose quoted evidence ChartLedger could not
 * find in the document requires a comment — unverified evidence is never
 * accepted silently.
 */
export async function recordDecision(
  input: DecisionInput,
): Promise<SuggestionRecord> {
  await ensureAiSchema();
  const reviewer = cleanReviewer(input.reviewer);

  const before = await aiOne<SuggestionRecord>(
    "select * from ai_suggestions where id = $1",
    [input.suggestionId],
  );
  if (!before) throw new Error(`No suggestion found with id ${input.suggestionId}.`);

  const approved = await aiOne<{ chart_id: string }>(
    "select chart_id from ai_approvals where document_id = $1",
    [before.document_id],
  );
  if (approved) {
    throw new Error(
      `${before.document_id} was already approved into the ledger as ${approved.chart_id}. Its decisions are now part of the audit trail and cannot be changed.`,
    );
  }

  const comment = (input.comment ?? "").trim();

  if (input.action === "comment") {
    if (!comment) throw new Error("A comment cannot be empty.");
    await logReview(before.document_id, {
      extractionId: before.extraction_id,
      suggestionId: before.id,
      action: "comment",
      reviewer,
      comment,
    });
    const updated = await aiOne<SuggestionRecord>(
      `update ai_suggestions set reviewer_comment = $2, decided_by = $3
       where id = $1 returning *`,
      [before.id, comment, reviewer],
    );
    return updated ?? before;
  }

  let finalCode: string | null = null;
  let finalDescription: string | null = null;
  let decision: SuggestionRecord["decision"];

  if (input.action === "accept") {
    decision = "accepted";
    finalCode = before.code;
    finalDescription = before.description;
    if (before.evidence_verification !== "verified" && !comment) {
      throw new Error(
        `${before.code} cannot be accepted without a comment: ChartLedger could not match its quoted evidence to the stored document (${before.evidence_verification === "unverifiable" ? "the source is a PDF, which is not indexed locally" : "the quote was not found in the document text"}). Record why you are accepting it.`,
      );
    }
  } else if (input.action === "reject") {
    decision = "rejected";
    if (!comment) {
      throw new Error(
        `Rejecting ${before.code} requires a reason — the reason is what makes the audit trail useful.`,
      );
    }
  } else {
    decision = "edited";
    const code = (input.code ?? "").trim().toUpperCase();
    if (!code) throw new Error("An edited suggestion needs a replacement code.");
    if (!isIcd10cmShaped(code)) {
      throw new Error(
        `${code} is not shaped like an ICD-10-CM code (for example J02.0 or I10).`,
      );
    }
    if (!comment) {
      throw new Error("An edit requires a comment explaining what was changed and why.");
    }
    finalCode = code;
    finalDescription = (input.description ?? "").trim() || before.description;
  }

  const updated = await aiOne<SuggestionRecord>(
    `update ai_suggestions set
       decision = $2, final_code = $3, final_description = $4,
       reviewer_comment = $5, decided_by = $6, decided_at = now()
     where id = $1 returning *`,
    [before.id, decision, finalCode, finalDescription, comment || null, reviewer],
  );

  await logReview(before.document_id, {
    extractionId: before.extraction_id,
    suggestionId: before.id,
    action: input.action,
    reviewer,
    comment: comment || null,
    before: {
      decision: before.decision,
      code: before.final_code ?? before.code,
      description: before.final_description ?? before.description,
    },
    after: {
      decision,
      code: finalCode ?? before.code,
      description: finalDescription ?? before.description,
    },
  });

  return updated ?? before;
}

/* ----------------------------------------------------- review state */

export interface ReviewState {
  document: ChartDocument;
  extraction: ExtractionRecord | null;
  suggestions: SuggestionRecord[];
  pendingCount: number;
  acceptedCount: number;
  rejectedCount: number;
  editedCount: number;
  unverifiedAccepted: number;
  inferredAccepted: number;
  lowConfidenceAccepted: number;
  blockingGaps: number;
  ambiguityCount: number;
  proposedOutcome: Outcome;
  outcomeReasons: string[];
  blockers: string[];
  approval: ApprovalRecord | null;
}

const LOW_CONFIDENCE = 0.75;

/** Chooses the coding outcome the review state implies, with its reasons. */
export function proposeOutcome(
  suggestions: SuggestionRecord[],
  payload: ClinicalExtraction | null,
): { outcome: Outcome; reasons: string[] } {
  const decided = suggestions.filter(
    (s) => s.decision === "accepted" || s.decision === "edited",
  );
  const edited = suggestions.filter((s) => s.decision === "edited");
  const blockingGaps = (payload?.documentation_gaps ?? []).filter(
    (g) => g.blocks_coding,
  );
  const ambiguities = payload?.ambiguities ?? [];
  const reasons: string[] = [];

  if (decided.length === 0) {
    reasons.push(
      "No code survived review, so the chart could not be coded from this documentation.",
    );
    if (blockingGaps.length) {
      reasons.push(
        `${blockingGaps.length} documentation gap(s) block coding outright.`,
      );
    }
    return { outcome: "missing_documentation", reasons };
  }

  if (edited.length) {
    reasons.push(
      `${edited.length} suggestion(s) were edited by the reviewer rather than accepted as proposed.`,
    );
  }
  const unverified = decided.filter((s) => s.evidence_verification !== "verified");
  if (unverified.length) {
    reasons.push(
      `${unverified.length} accepted code(s) carry evidence ChartLedger could not match to the document.`,
    );
  }
  const inferred = decided.filter((s) => s.basis === "inferred");
  if (inferred.length) {
    reasons.push(`${inferred.length} accepted code(s) were inferred rather than documented.`);
  }
  const low = decided.filter(
    (s) => s.confidence !== null && s.confidence < LOW_CONFIDENCE,
  );
  if (low.length) {
    reasons.push(
      `${low.length} accepted code(s) came through below ${Math.round(LOW_CONFIDENCE * 100)}% confidence.`,
    );
  }
  if (ambiguities.length) {
    reasons.push(`${ambiguities.length} ambiguity or conflict was raised on this chart.`);
  }
  if (blockingGaps.length) {
    reasons.push(`${blockingGaps.length} documentation gap(s) block part of the coding.`);
  }

  if (reasons.length) {
    reasons.unshift(
      "Senior coder judgement was required to release this chart, so it prices as human review.",
    );
    return { outcome: "human_review", reasons };
  }

  reasons.push(
    `All ${decided.length} code(s) were accepted as proposed, each with evidence matched to the document and no gaps or ambiguities outstanding.`,
  );
  return { outcome: "auto_coded", reasons };
}

export async function reviewState(documentId: string): Promise<ReviewState | null> {
  const document = await getDocument(documentId);
  if (!document) return null;

  const extraction = await latestExtraction(document.id);
  const suggestions = extraction ? await listSuggestions(extraction.id) : [];
  const payload = extraction?.payload ?? null;
  const approval = await getApproval(document.id);

  const pendingCount = suggestions.filter((s) => s.decision === "pending").length;
  const acceptedCount = suggestions.filter((s) => s.decision === "accepted").length;
  const rejectedCount = suggestions.filter((s) => s.decision === "rejected").length;
  const editedCount = suggestions.filter((s) => s.decision === "edited").length;
  const decided = suggestions.filter(
    (s) => s.decision === "accepted" || s.decision === "edited",
  );

  const { outcome, reasons } = proposeOutcome(suggestions, payload);

  const blockers: string[] = [];
  if (!extraction) blockers.push("No extraction has been run for this document yet.");
  else if (extraction.status !== "succeeded") {
    blockers.push(
      `The latest extraction is ${extraction.status}${extraction.error ? `: ${extraction.error}` : ""}.`,
    );
  } else if (extraction.is_fixture) {
    blockers.push(
      "This extraction is a labelled development fixture, not model output. A fixture can be previewed but never approved into the chart ledger.",
    );
  }
  if (pendingCount > 0) {
    blockers.push(
      `${pendingCount} suggestion(s) still have no reviewer decision. Accept, edit or reject each one.`,
    );
  }
  if (approval) {
    blockers.push(
      `Already approved into the chart ledger as ${approval.chart_id}. A chart cannot enter the ledger twice.`,
    );
  }

  return {
    document,
    extraction,
    suggestions,
    pendingCount,
    acceptedCount,
    rejectedCount,
    editedCount,
    unverifiedAccepted: decided.filter((s) => s.evidence_verification !== "verified")
      .length,
    inferredAccepted: decided.filter((s) => s.basis === "inferred").length,
    lowConfidenceAccepted: decided.filter(
      (s) => s.confidence !== null && s.confidence < LOW_CONFIDENCE,
    ).length,
    blockingGaps: (payload?.documentation_gaps ?? []).filter((g) => g.blocks_coding)
      .length,
    ambiguityCount: (payload?.ambiguities ?? []).length,
    proposedOutcome: outcome,
    outcomeReasons: reasons,
    blockers,
    approval,
  };
}

export async function getApproval(
  documentId: string,
): Promise<ApprovalRecord | null> {
  return aiOne<ApprovalRecord>(
    "select * from ai_approvals where document_id = $1",
    [documentId],
  );
}

/* ------------------------------------------------------- approval */

export interface ApproveInput {
  documentId: string;
  reviewer: string;
  /** Overrides the proposed outcome. Must still be one of the three rates. */
  outcome?: Outcome;
  note?: string;
  /**
   * Runs the whole approval, including the ledger insert, inside a transaction
   * that is then rolled back. Used for the confirmation preview and for
   * verifying the path without writing to the ledger.
   */
  dryRun?: boolean;
}

export interface ApprovalResult {
  dryRun: boolean;
  chartId: string;
  outcome: Outcome;
  proposedOutcome: Outcome;
  billableCents: number;
  acceptedCount: number;
  rejectedCount: number;
  editedCount: number;
  codes: string[];
  alreadyApproved: boolean;
  reasons: string[];
}

class DryRunRollback extends Error {
  constructor(readonly result: ApprovalResult) {
    super("dry run rolled back");
  }
}

async function reserveChartId(client: PoolClient): Promise<string> {
  // Same reservation the ledger uses: push the sequence past any explicitly
  // inserted id, then take the next value.
  await client.query(
    `select setval('chart_seq', greatest(
       coalesce((select max(substring(id from '[0-9]+$')::int) from charts), 0),
       (select last_value from chart_seq)
     ))`,
  );
  const res = await client.query<{ n: string }>("select nextval('chart_seq') as n");
  return `CHART-${String(Number(res.rows[0].n)).padStart(6, "0")}`;
}

/**
 * The only path from AI extraction into the chart ledger.
 *
 * Refuses unless a named reviewer has decided every suggestion on a succeeded,
 * non-fixture extraction. The `ai_approvals` primary key is the document id, so
 * one document can only ever produce one chart — a second approval returns the
 * first chart instead of billing again.
 */
export async function approveOutcome(
  input: ApproveInput,
): Promise<ApprovalResult> {
  await ensureAiSchema();
  const reviewer = cleanReviewer(input.reviewer);
  const dryRun = Boolean(input.dryRun);

  const state = await reviewState(input.documentId);
  if (!state) throw new Error(`No intake document found with id ${input.documentId}.`);

  if (state.approval) {
    return {
      dryRun,
      chartId: state.approval.chart_id,
      outcome: state.approval.outcome,
      proposedOutcome: state.approval.proposed_outcome,
      billableCents: state.approval.billable_cents,
      acceptedCount: state.approval.accepted_count,
      rejectedCount: state.approval.rejected_count,
      editedCount: state.approval.edited_count,
      codes: state.suggestions
        .filter((s) => s.decision === "accepted" || s.decision === "edited")
        .map((s) => s.final_code ?? s.code),
      alreadyApproved: true,
      reasons: [
        `${state.document.id} was already approved as ${state.approval.chart_id}. No second chart was created and nothing was billed again.`,
      ],
    };
  }

  const extraction = state.extraction;
  if (!extraction || extraction.status !== "succeeded") {
    throw new Error(
      "Approval needs a succeeded extraction. Run extraction first and resolve any failure.",
    );
  }
  if (extraction.is_fixture && !dryRun) {
    throw new Error(
      "This extraction is a labelled development fixture, not model output. ChartLedger refuses to bill a chart from a fixture. Set an ANTHROPIC_API_KEY and run a real extraction.",
    );
  }
  if (state.pendingCount > 0) {
    throw new Error(
      `${state.pendingCount} suggestion(s) still have no reviewer decision. Every suggestion must be accepted, edited or rejected before approval.`,
    );
  }

  const outcome = input.outcome ?? state.proposedOutcome;
  if (!OUTCOMES[outcome]) {
    throw new Error(`Unknown coding outcome: ${outcome}`);
  }
  const spec = outcomeSpec(outcome);

  const customerId = await getConfig("customer_id");
  if (!customerId) {
    throw new Error(
      "Stripe is not configured yet, so an approved chart has no customer to bill. Open Settings → Stripe Integration and run Provision Stripe Billing first.",
    );
  }

  const accepted = state.suggestions.filter(
    (s) => s.decision === "accepted" || s.decision === "edited",
  );
  const codes = accepted.map((s) => s.final_code ?? s.code);
  const payload = extraction.payload;
  const specialty =
    (payload?.encounter.specialty || "").trim() ||
    "Specialty not documented (AI intake)";
  const payer = (payload?.encounter.payer || "").trim() || "Payer not documented";

  const reasons = [...state.outcomeReasons];
  if (input.outcome && input.outcome !== state.proposedOutcome) {
    reasons.unshift(
      `The reviewer set the outcome to ${spec.label}; ChartLedger had proposed ${outcomeSpec(state.proposedOutcome).label}.`,
    );
  }

  const note = (input.note ?? "").trim() || null;

  const run = async (client: PoolClient): Promise<ApprovalResult> => {
    // A new, clearly named delivery partner. Insert-only: no existing vendor
    // row is ever updated by this feature.
    await client.query(
      `insert into vendors (id, name, city, coders) values ($1,$2,$3,$4)
       on conflict (id) do nothing`,
      [AI_VENDOR.id, AI_VENDOR.name, AI_VENDOR.city, AI_VENDOR.coders],
    );

    const chartId = await reserveChartId(client);
    const now = new Date();
    const period = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;

    await client.query(
      `insert into charts (
         id, stripe_customer_id, outcome, billable_cents, specialty, payer,
         cpt_count, icd_count, vendor_id, coder_ref, processed_at, period,
         billing_status, audit_status, meter_event_status
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'pending','not_audited','not_sent')`,
      [
        chartId,
        customerId,
        outcome,
        spec.unitAmountCents,
        specialty,
        payer,
        0,
        codes.length,
        AI_VENDOR.id,
        `RVW-${reviewer.replace(/[^A-Za-z0-9]+/g, "-").toUpperCase().slice(0, 20)}`,
        now.toISOString(),
        period,
      ],
    );

    await client.query(
      `insert into ai_approvals (
         document_id, extraction_id, chart_id, outcome, billable_cents,
         proposed_outcome, reviewer, accepted_count, rejected_count,
         edited_count, note
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        state.document.id,
        extraction.id,
        chartId,
        outcome,
        spec.unitAmountCents,
        state.proposedOutcome,
        reviewer,
        state.acceptedCount,
        state.rejectedCount,
        state.editedCount,
        note,
      ],
    );

    await logReview(
      state.document.id,
      {
        extractionId: extraction.id,
        action: dryRun ? "approve_preview" : "approve",
        reviewer,
        comment: note,
        after: {
          chart_id: chartId,
          outcome,
          billable_cents: spec.unitAmountCents,
          codes,
          proposed_outcome: state.proposedOutcome,
          dry_run: dryRun,
        },
      },
      client,
    );

    await client.query(
      "insert into activity (kind, message, ref) values ($1,$2,$3)",
      [
        "ai_chart_approved",
        `${state.document.id} approved by ${reviewer} → ${chartId} (${spec.label}, $${(spec.unitAmountCents / 100).toFixed(2)}) · ledger only, no Stripe call`,
        chartId,
      ],
    );

    const result: ApprovalResult = {
      dryRun,
      chartId,
      outcome,
      proposedOutcome: state.proposedOutcome,
      billableCents: spec.unitAmountCents,
      acceptedCount: state.acceptedCount,
      rejectedCount: state.rejectedCount,
      editedCount: state.editedCount,
      codes,
      alreadyApproved: false,
      reasons,
    };

    if (dryRun) throw new DryRunRollback(result);
    return result;
  };

  try {
    return await transaction(run);
  } catch (err) {
    if (err instanceof DryRunRollback) return err.result;
    throw err;
  }
}
