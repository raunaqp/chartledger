import { query, one, getConfigMap } from "./db";
import { stripeMeterUsage, type MeterUsageRow } from "./billing";
import { storedStripeConfig } from "./stripe-setup";
import { OUTCOME_LIST } from "./pricing";
import type { Chart, InvoiceRecord, Outcome } from "./types";

/**
 * Read-only data for the guided demo.
 *
 * Everything here is either (a) a synthetic chart record from the ledger, or
 * (b) a real Stripe object id / figure read back from Stripe. Nothing in this
 * module mutates Stripe or the ledger — a judge exploring the demo cannot
 * create a charge, an invoice or a credit note.
 */

/** Deterministic synthetic patient reference. Never real patient information. */
export function syntheticPatientRef(chartId: string): string {
  let h = 2166136261;
  for (let i = 0; i < chartId.length; i++) {
    h ^= chartId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const n = Math.abs(h) % 100000;
  return `PT-${String(n).padStart(5, "0")}-SYN`;
}

export interface DemoChart {
  id: string;
  patientRef: string;
  outcome: Outcome;
  outcomeLabel: string;
  billableCents: number;
  specialty: string;
  payer: string;
  cptCount: number;
  icdCount: number;
  vendorId: string;
  coderRef: string;
  processedAt: string;
  billingStatus: Chart["billing_status"];
  auditStatus: Chart["audit_status"];
  meterEventStatus: Chart["meter_event_status"];
  meterEventName: string | null;
  meterEventIdentifier: string | null;
  invoiceId: string | null;
  creditNoteId: string | null;
  creditCents: number | null;
  auditReason: string | null;
  /** Why this record is in the demo set. */
  highlight: string;
}

function toDemoChart(
  c: Chart & { reason?: string | null },
  highlight: string,
): DemoChart {
  const spec = OUTCOME_LIST.find((o) => o.key === c.outcome)!;
  return {
    id: c.id,
    patientRef: syntheticPatientRef(c.id),
    outcome: c.outcome,
    outcomeLabel: spec.label,
    billableCents: c.billable_cents,
    specialty: c.specialty,
    payer: c.payer,
    cptCount: c.cpt_count,
    icdCount: c.icd_count,
    vendorId: c.vendor_id,
    coderRef: c.coder_ref,
    processedAt: c.processed_at,
    billingStatus: c.billing_status,
    auditStatus: c.audit_status,
    meterEventStatus: c.meter_event_status,
    meterEventName: c.meter_event_name,
    meterEventIdentifier: c.meter_event_identifier,
    invoiceId: c.stripe_invoice_id,
    creditNoteId: c.credit_note_id,
    creditCents: c.credit_cents,
    auditReason: c.reason ?? null,
    highlight,
  };
}

/**
 * ~15 synthetic records chosen to cover every case the walkthrough explains.
 * Real rows from the chart ledger — not a parallel fixture, so what a judge
 * reads in the demo is the same data the application bills from.
 */
export async function demoSample(): Promise<DemoChart[]> {
  const pick = async (
    sql: string,
    params: unknown[],
    highlight: string,
  ): Promise<DemoChart[]> => {
    const rows = await query<Chart & { reason?: string | null }>(sql, params);
    return rows.map((r) => toDemoChart(r, highlight));
  };

  const failedAfterInvoice = await pick(
    `select c.*, a.reason from charts c
       join audits a on a.chart_id = c.id and a.result = 'failed'
     where a.correction_status = 'credit_note_created'
     order by a.created_at desc limit 2`,
    [],
    "Failed quality audit AFTER invoicing — corrected with a real Stripe credit note",
  );

  const failedBeforeInvoice = await pick(
    `select c.*, a.reason from charts c
       join audits a on a.chart_id = c.id and a.result = 'failed'
     where a.correction_status = 'excluded_pre_invoice'
     order by a.created_at desc limit 2`,
    [],
    "Failed quality audit BEFORE invoicing — its Stripe meter event was cancelled",
  );

  const exclude = [...failedAfterInvoice, ...failedBeforeInvoice].map((c) => c.id);
  const notIn = exclude.length ? exclude : ["__none__"];

  const byOutcome: DemoChart[] = [];
  for (const spec of OUTCOME_LIST) {
    const rows = await pick(
      `select * from charts
       where outcome = $1 and meter_event_status = 'sent' and id <> all($2::text[])
       order by processed_at desc limit 3`,
      [spec.key, notIn],
      spec.key === "auto_coded"
        ? "Coded end-to-end with no escalation — billed at the auto-coded rate"
        : spec.key === "human_review"
          ? "Escalated to a senior certified coder before release"
          : "Could not be coded — returned to the provider, billed at the triage rate",
    );
    byOutcome.push(...rows);
  }

  const notYetInvoiced = await pick(
    `select * from charts
     where billing_status = 'metered' and audit_status = 'not_audited'
       and id <> all($1::text[])
     order by processed_at desc limit 2`,
    [notIn],
    "Delivered and metered in Stripe, not yet on an invoice",
  );

  const historical = await pick(
    `select * from charts where meter_event_status = 'historical'
     order by processed_at desc limit 3`,
    [],
    "Seeded prior-period history — never sent to Stripe",
  );

  const seen = new Set<string>();
  return [
    ...failedAfterInvoice,
    ...failedBeforeInvoice,
    ...notYetInvoiced,
    ...byOutcome,
    ...historical,
  ]
    .filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))
    .slice(0, 15);
}

export interface StripeEvidence {
  configured: boolean;
  customerId: string | null;
  subscriptionId: string | null;
  productId: string | null;
  meters: { outcome: Outcome; label: string; meterId: string | null; eventName: string; unitAmountCents: number; priceId: string | null }[];
  invoice: InvoiceRecord | null;
  creditNotes: { chartId: string; creditNoteId: string; creditCents: number; reason: string | null }[];
  cancelledMeterEvents: { chartId: string; identifier: string | null; eventName: string | null; creditCents: number | null; reason: string | null }[];
  usage: MeterUsageRow[];
  webhookEvents: { id: string; type: string; note: string | null }[];
  customerBalanceCents: number | null;
}

/** Real, read-only Stripe evidence shown alongside the walkthrough. */
export async function stripeEvidence(): Promise<StripeEvidence> {
  const cfg = await storedStripeConfig();
  const cfgMap = await getConfigMap();
  const configured = Boolean(cfg.customerId && cfg.subscriptionId);

  const invoice = await one<InvoiceRecord>(
    `select * from invoices where coalesce(total_cents,0) > 0
     order by created_at desc limit 1`,
  );

  const creditNotes = await query<{
    chartId: string;
    creditNoteId: string;
    creditCents: number;
    reason: string | null;
  }>(
    `select chart_id as "chartId", stripe_credit_note_id as "creditNoteId",
            credit_cents as "creditCents", reason
     from audits where stripe_credit_note_id is not null
     order by created_at desc limit 5`,
  );

  const cancelledMeterEvents = await query<{
    chartId: string;
    identifier: string | null;
    eventName: string | null;
    creditCents: number | null;
    reason: string | null;
  }>(
    `select c.id as "chartId", c.meter_event_identifier as identifier,
            c.meter_event_name as "eventName", c.credit_cents as "creditCents", a.reason
     from charts c join audits a on a.chart_id = c.id and a.result = 'failed'
     where c.meter_event_status = 'cancelled'
     order by a.created_at desc limit 5`,
  );

  const webhookEvents = await query<{ id: string; type: string; note: string | null }>(
    `select id, type, note from stripe_events order by received_at desc limit 5`,
  );

  let usage: MeterUsageRow[] = [];
  if (configured) {
    try {
      usage = await stripeMeterUsage();
    } catch {
      usage = [];
    }
  }

  return {
    configured,
    customerId: cfg.customerId,
    subscriptionId: cfg.subscriptionId,
    productId: cfg.productId,
    meters: OUTCOME_LIST.map((spec) => ({
      outcome: spec.key,
      label: spec.label,
      meterId: cfgMap[spec.meterConfigKey] ?? null,
      eventName: spec.eventName,
      unitAmountCents: spec.unitAmountCents,
      priceId: cfgMap[spec.priceConfigKey] ?? null,
    })),
    invoice,
    creditNotes,
    cancelledMeterEvents,
    usage,
    webhookEvents,
    customerBalanceCents: null,
  };
}
