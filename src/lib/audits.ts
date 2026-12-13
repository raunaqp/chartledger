import type Stripe from "stripe";
import { stripe, describeStripeError } from "./stripe";
import { query, one, logActivity, transaction } from "./db";
import { getChart } from "./ledger";
import { outcomeSpec } from "./pricing";
import type { AuditRecord, Chart, CorrectionStatus } from "./types";

/**
 * Quality audit and automatic financial correction.
 *
 * This is the core of ChartLedger: when the US buyer fails an outsourced chart
 * in their quality audit, the matching financial correction is applied in
 * Stripe automatically, and no chart can be corrected twice.
 */

export interface FailChartResult {
  chartId: string;
  creditKey: string;
  scenario: "pre_invoice" | "post_invoice" | "historical";
  correctionStatus: CorrectionStatus;
  creditCents: number;
  creditNoteId: string | null;
  meterAdjustmentApplied: boolean;
  invoiceId: string | null;
  message: string;
  alreadyCorrected: boolean;
}

/** One credit key per chart + audit generation — the duplicate-credit guard. */
function creditKeyFor(chartId: string): string {
  return `audit:${chartId}:v1`;
}

async function existingAudit(creditKey: string): Promise<AuditRecord | null> {
  return one<AuditRecord>("select * from audits where credit_key = $1", [creditKey]);
}

/**
 * Cancels a meter event that has already reached Stripe, so withdrawn usage
 * never lands on an invoice. Only possible within 24h of the original event.
 */
async function cancelMeterEvent(chart: Chart): Promise<{ ok: boolean; error?: string }> {
  if (chart.meter_event_status !== "sent" || !chart.meter_event_identifier) {
    return { ok: false, error: "No accepted meter event to cancel." };
  }
  try {
    await stripe().billing.meterEventAdjustments.create({
      event_name: chart.meter_event_name ?? outcomeSpec(chart.outcome).eventName,
      type: "cancel",
      cancel: { identifier: chart.meter_event_identifier },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: describeStripeError(err) };
  }
}

export async function passChart(
  chartId: string,
  note?: string,
): Promise<{ chartId: string; message: string }> {
  const chart = await getChart(chartId);
  if (!chart) throw new Error(`Chart ${chartId} not found in the ledger.`);
  if (chart.audit_status === "failed") {
    throw new Error(
      `${chart.id} has already failed audit and been financially corrected. Reversing a correction is not supported.`,
    );
  }
  await query("update charts set audit_status = 'passed' where id = $1", [chart.id]);
  await query(
    `insert into audits (chart_id, credit_key, result, reason, original_cents, credit_cents, correction_status)
     values ($1,$2,'passed',$3,$4,0,'excluded_pre_invoice')
     on conflict (credit_key) do nothing`,
    [chart.id, `pass:${chart.id}:${Date.now()}`, note ?? null, chart.billable_cents],
  );
  await logActivity("audit_pass", `${chart.id} passed quality audit`, chart.id);
  return { chartId: chart.id, message: `${chart.id} marked as passing quality audit.` };
}

export async function failChart(
  chartId: string,
  reason: string,
): Promise<FailChartResult> {
  const chart = await getChart(chartId);
  if (!chart) throw new Error(`Chart ${chartId} not found in the ledger.`);
  if (!reason || reason.trim().length < 4) {
    throw new Error("A failure reason is required to record a quality audit failure.");
  }

  const creditKey = creditKeyFor(chart.id);

  /* ------------------------------------------- duplicate credit guard */
  const prior = await existingAudit(creditKey);
  if (prior && prior.result === "failed" && prior.correction_status !== "failed") {
    return {
      chartId: chart.id,
      creditKey,
      scenario:
        prior.correction_status === "credit_note_created"
          ? "post_invoice"
          : prior.correction_status === "historical"
            ? "historical"
            : "pre_invoice",
      correctionStatus: prior.correction_status,
      creditCents: prior.credit_cents,
      creditNoteId: prior.stripe_credit_note_id,
      meterAdjustmentApplied: false,
      invoiceId: chart.stripe_invoice_id,
      alreadyCorrected: true,
      message: `${chart.id} was already corrected under credit key ${creditKey}. No second credit was issued.`,
    };
  }

  const creditCents = chart.billable_cents;

  /* --------------------------------- scenario 1: not yet on an invoice */
  if (chart.billing_status === "pending" || chart.billing_status === "metered") {
    const adj =
      chart.meter_event_status === "sent"
        ? await cancelMeterEvent(chart)
        : { ok: false, error: undefined as string | undefined };

    const correctionStatus: CorrectionStatus = "excluded_pre_invoice";
    await transaction(async (client) => {
      // Reflect what actually happened to the usage in Stripe: 'cancelled' when
      // the meter event was withdrawn, 'skipped' when none was ever sent.
      await client.query(
        `update charts set audit_status = 'failed', billing_status = 'excluded',
                           credit_cents = $2,
                           meter_event_status = $3
         where id = $1`,
        [
          chart.id,
          creditCents,
          adj.ok ? "cancelled" : chart.meter_event_status === "sent" ? "sent" : "skipped",
        ],
      );
      await client.query(
        `insert into audits (chart_id, credit_key, result, reason, original_cents,
                             credit_cents, correction_status, error)
         values ($1,$2,'failed',$3,$4,$5,$6,$7)
         on conflict (credit_key) do update set
           reason = excluded.reason,
           correction_status = excluded.correction_status,
           error = excluded.error`,
        [
          chart.id,
          creditKey,
          reason.trim(),
          chart.billable_cents,
          creditCents,
          correctionStatus,
          adj.ok ? null : (adj.error ?? null),
        ],
      );
    });

    const detail = adj.ok
      ? "Its meter event was cancelled in Stripe, so the usage will not reach an invoice."
      : chart.meter_event_status === "sent"
        ? `Stripe would not cancel the meter event (${adj.error}); the chart is excluded from billable usage locally and will not be attributed to an invoice.`
        : "No usage had been submitted to Stripe yet, so nothing was billed.";

    await logActivity(
      "audit_fail",
      `${chart.id} failed audit before invoicing · $${(creditCents / 100).toFixed(2)} withheld`,
      chart.id,
    );

    return {
      chartId: chart.id,
      creditKey,
      scenario: "pre_invoice",
      correctionStatus,
      creditCents,
      creditNoteId: null,
      meterAdjustmentApplied: adj.ok,
      invoiceId: null,
      alreadyCorrected: false,
      message: `${chart.id} withdrawn from billable usage before invoicing. ${detail} No credit note was created, because there is no invoice to credit.`,
    };
  }

  /* ------------------------ seeded historical chart: no Stripe invoice */
  if (chart.billing_status === "invoiced" && !chart.stripe_invoice_id) {
    await transaction(async (client) => {
      await client.query(
        `update charts set audit_status = 'failed', credit_cents = $2 where id = $1`,
        [chart.id, creditCents],
      );
      await client.query(
        `insert into audits (chart_id, credit_key, result, reason, original_cents,
                             credit_cents, correction_status, error)
         values ($1,$2,'failed',$3,$4,$5,'historical',$6)
         on conflict (credit_key) do update set reason = excluded.reason`,
        [
          chart.id,
          creditKey,
          reason.trim(),
          chart.billable_cents,
          creditCents,
          "Chart belongs to a seeded historical period with no Stripe invoice behind it.",
        ],
      );
    });
    await logActivity(
      "audit_fail",
      `${chart.id} (historical period) failed audit · $${(creditCents / 100).toFixed(2)} credit recorded in the ledger only`,
      chart.id,
    );
    return {
      chartId: chart.id,
      creditKey,
      scenario: "historical",
      correctionStatus: "historical",
      creditCents,
      creditNoteId: null,
      meterAdjustmentApplied: false,
      invoiceId: null,
      alreadyCorrected: false,
      message: `${chart.id} is part of the seeded historical workload and has no Stripe invoice behind it, so no credit note can be created. The $${(creditCents / 100).toFixed(2)} correction is recorded in the chart ledger only. Fail a chart from the current period to see a real Stripe credit note.`,
    };
  }

  /* ---------------------------- scenario 2: already on a real invoice */
  const invoiceId = chart.stripe_invoice_id!;
  let invoice;
  try {
    invoice = await stripe().invoices.retrieve(invoiceId);
  } catch (err) {
    throw new Error(
      `Could not load Stripe invoice ${invoiceId} to credit: ${describeStripeError(err)}`,
    );
  }
  if (invoice.status === "draft") {
    throw new Error(
      `Invoice ${invoiceId} is still a draft. Finalize it on the Billing page before issuing a credit note — Stripe only accepts credit notes against finalized invoices.`,
    );
  }
  if (invoice.status === "void") {
    throw new Error(`Invoice ${invoiceId} is void; there is nothing to credit.`);
  }

  // Never credit more than the invoice can absorb.
  const creditable = Math.min(
    creditCents,
    (invoice.total ?? 0) - (invoice.pre_payment_credit_notes_amount ?? 0) -
      (invoice.post_payment_credit_notes_amount ?? 0),
  );
  if (creditable <= 0) {
    await query(
      `insert into audits (chart_id, credit_key, result, reason, original_cents, credit_cents, correction_status, error)
       values ($1,$2,'failed',$3,$4,0,'failed',$5)
       on conflict (credit_key) do update set error = excluded.error, correction_status = 'failed'`,
      [
        chart.id,
        creditKey,
        reason.trim(),
        chart.billable_cents,
        `Invoice ${invoiceId} has no remaining creditable amount.`,
      ],
    );
    throw new Error(
      `Invoice ${invoiceId} has no remaining creditable balance, so no credit note was created for ${chart.id}.`,
    );
  }

  // `amount` is the total of the credit note. For an invoice that is already
  // paid, the amount must also be allocated: `credit_amount` puts it on the
  // customer balance, where Stripe applies it to the next invoice. For an open
  // invoice, Stripe reduces that invoice's amount due directly.
  const createParams: Stripe.CreditNoteCreateParams = {
    invoice: invoiceId,
    amount: creditable,
    reason: "product_unsatisfactory",
    memo: `ChartLedger quality audit failure · ${chart.id} · ${reason.trim()}`,
    metadata: {
      chartledger_chart_id: chart.id,
      chartledger_credit_key: creditKey,
      chartledger_vendor_id: chart.vendor_id,
      chartledger_outcome: chart.outcome,
    },
  };
  if (invoice.status === "paid") {
    createParams.credit_amount = creditable;
  }

  // Two layers, each doing its own job:
  //  - the unique `credit_key` column plus the pre-flight check above are the
  //    business guard: one chart audit can only ever produce one credit;
  //  - this Stripe idempotency key is the network guard: an identical replayed
  //    request returns the original credit note instead of issuing a second.
  // The key is scoped to the request's material parameters, so a legitimately
  // different request (different invoice, amount or allocation) is not refused
  // by Stripe for reusing a key with changed parameters.
  const idempotencyKey = `${creditKey}:${invoiceId}:${creditable}:${
    invoice.status === "paid" ? "balance" : "amount_due"
  }`;

  try {
    const creditNote = await stripe().creditNotes.create(createParams, {
      idempotencyKey,
    });

    await transaction(async (client) => {
      await client.query(
        `update charts set audit_status = 'failed', credit_cents = $2, credit_note_id = $3 where id = $1`,
        [chart.id, creditable, creditNote.id],
      );
      await client.query(
        `insert into audits (chart_id, credit_key, result, reason, original_cents,
                             credit_cents, correction_status, stripe_credit_note_id)
         values ($1,$2,'failed',$3,$4,$5,'credit_note_created',$6)
         on conflict (credit_key) do update set
           correction_status = 'credit_note_created',
           stripe_credit_note_id = excluded.stripe_credit_note_id,
           credit_cents = excluded.credit_cents,
           error = null`,
        [chart.id, creditKey, reason.trim(), chart.billable_cents, creditable, creditNote.id],
      );
    });

    await logActivity(
      "credit_note",
      `Stripe credit note ${creditNote.id} issued for ${chart.id} · $${(creditable / 100).toFixed(2)} against invoice ${invoiceId}`,
      creditNote.id,
    );

    return {
      chartId: chart.id,
      creditKey,
      scenario: "post_invoice",
      correctionStatus: "credit_note_created",
      creditCents: creditable,
      creditNoteId: creditNote.id,
      meterAdjustmentApplied: false,
      invoiceId,
      alreadyCorrected: false,
      message: `Stripe credit note ${creditNote.id} created for $${(creditable / 100).toFixed(2)} against invoice ${invoiceId}. ${
        invoice.status === "paid"
          ? "The credit is applied to the customer balance and offsets the next Stripe invoice."
          : "Stripe reduced the amount due on that open invoice by the credited amount."
      }`,
    };
  } catch (err) {
    const message = describeStripeError(err);
    await query(
      `insert into audits (chart_id, credit_key, result, reason, original_cents, credit_cents, correction_status, error)
       values ($1,$2,'failed',$3,$4,$5,'failed',$6)
       on conflict (credit_key) do update set correction_status = 'failed', error = excluded.error`,
      [chart.id, creditKey, reason.trim(), chart.billable_cents, creditable, message],
    );
    throw new Error(
      `Credit note for ${chart.id} failed: ${message}. The audit is recorded as a pending correction and can be retried — the credit key prevents a double credit.`,
    );
  }
}

/** Retries corrections that previously errored, using the same credit key. */
export async function retryCorrection(chartId: string): Promise<FailChartResult> {
  const audit = await existingAudit(creditKeyFor(chartId));
  if (!audit) throw new Error(`No recorded audit for ${chartId}.`);
  if (audit.correction_status !== "failed") {
    throw new Error(
      `${chartId} does not have a failed correction to retry (status: ${audit.correction_status}).`,
    );
  }
  await query("delete from audits where credit_key = $1", [audit.credit_key]);
  return failChart(chartId, audit.reason ?? "Quality audit failure (retry)");
}

export async function auditHistory(limit = 100): Promise<
  (AuditRecord & { outcome: string; vendor_id: string; period: string })[]
> {
  return query(
    `select a.*, c.outcome, c.vendor_id, c.period
     from audits a join charts c on c.id = a.chart_id
     order by a.created_at desc limit $1`,
    [limit],
  );
}

/** Charts eligible to be failed in the live demo, best candidates first. */
export async function auditCandidates(limit = 25): Promise<Chart[]> {
  return query<Chart>(
    `select * from charts
     where audit_status = 'not_audited'
       and billing_status in ('invoiced','metered','pending')
     order by (stripe_invoice_id is not null) desc, processed_at desc
     limit $1`,
    [limit],
  );
}
