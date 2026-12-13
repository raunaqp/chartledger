import { one } from "./db";
import { outcomeSpec } from "./pricing";
import { syntheticPatientRef } from "./demo";
import type { Chart, Outcome } from "./types";

/**
 * The flagship chart: one synthetic record followed end to end, from intake at
 * the US provider through to the Stripe credit note that corrected it.
 *
 * Selected from the ledger rather than hard-coded, so it survives a reseed:
 * the most recent chart that completed the full lifecycle wins.
 */

export type EvidenceKind = "synthetic" | "stripe";

export interface LifecycleStage {
  n: number;
  title: string;
  summary: string;
  at: string | null;
  evidence: EvidenceKind;
  facts: { label: string; value: string; mono?: boolean }[];
}

export interface Flagship {
  chartId: string;
  patientRef: string;
  outcome: Outcome;
  outcomeLabel: string;
  billableCents: number;
  creditCents: number;
  invoiceId: string;
  invoiceStatus: string;
  invoiceTotalCents: number;
  invoiceUrl: string | null;
  creditNoteId: string;
  stages: LifecycleStage[];
}

type Row = Chart & {
  reason: string | null;
  credit_key: string;
  audited_at: string;
  invoice_status: string | null;
  invoice_total: number | null;
  hosted_invoice_url: string | null;
};

function money(cents: number) {
  return (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });
}

/**
 * Pinned so the walkthrough and any recorded demo always follow the same chart.
 * Override with FLAGSHIP_CHART_ID; falls back to the most recently completed
 * lifecycle if the pinned chart is not present (for example after a reseed).
 */
export const FLAGSHIP_CHART_ID =
  process.env.FLAGSHIP_CHART_ID ?? "CHART-002439";

const LIFECYCLE_SELECT = `
  select c.*, a.reason, a.credit_key, a.created_at as audited_at,
         i.status as invoice_status, i.total_cents as invoice_total,
         i.hosted_invoice_url
  from charts c
    join audits a on a.chart_id = c.id and a.result = 'failed'
                 and a.correction_status = 'credit_note_created'
    left join invoices i on i.id = c.stripe_invoice_id
  where c.credit_note_id is not null and c.stripe_invoice_id is not null`;

export async function flagshipChart(): Promise<Flagship | null> {
  const row =
    (await one<Row>(`${LIFECYCLE_SELECT} and c.id = $1 limit 1`, [
      FLAGSHIP_CHART_ID,
    ])) ??
    (await one<Row>(`${LIFECYCLE_SELECT} order by a.created_at desc limit 1`));
  if (!row) return null;

  const spec = outcomeSpec(row.outcome);
  const patientRef = syntheticPatientRef(row.id);
  const credit = row.credit_cents ?? row.billable_cents;

  const stages: LifecycleStage[] = [
    {
      n: 1,
      title: "Received from the provider",
      summary:
        "An encounter arrives from the US healthcare provider for coding. The record carries no patient identifiers — only a synthetic reference.",
      at: null,
      evidence: "synthetic",
      facts: [
        { label: "Chart", value: row.id, mono: true },
        { label: "Patient reference", value: patientRef, mono: true },
        { label: "Payer", value: row.payer },
        { label: "Specialty", value: row.specialty },
      ],
    },
    {
      n: 2,
      title: "Coded offshore",
      summary:
        "The India-based delivery partner codes the encounter and releases it without escalation.",
      at: row.processed_at,
      evidence: "synthetic",
      facts: [
        { label: "Delivery partner", value: row.vendor_id, mono: true },
        { label: "Coder", value: row.coder_ref, mono: true },
        {
          label: "Codes assigned",
          value: `${row.cpt_count} CPT · ${row.icd_count} ICD`,
        },
      ],
    },
    {
      n: 3,
      title: "Outcome classified and priced",
      summary: `No escalation and no missing documentation, so the chart is classified ${spec.label.toLowerCase()} and priced at the contracted rate.`,
      at: row.processed_at,
      evidence: "synthetic",
      facts: [
        { label: "Outcome", value: spec.label },
        { label: "Contracted rate", value: `${money(spec.unitAmountCents)} per chart` },
        { label: "Billable", value: money(row.billable_cents) },
      ],
    },
    {
      n: 4,
      title: "Usage recorded in Stripe",
      summary:
        "A meter event is submitted against the meter for this outcome. Its identifier is derived from the chart id, so a retry cannot bill the chart twice.",
      at: row.processed_at,
      evidence: "stripe",
      facts: [
        { label: "Meter event", value: row.meter_event_identifier ?? "—", mono: true },
        { label: "Event name", value: row.meter_event_name ?? spec.eventName, mono: true },
        { label: "Customer", value: row.stripe_customer_id, mono: true },
      ],
    },
    {
      n: 5,
      title: "Invoiced",
      summary:
        "Stripe aggregates the period's usage and issues a finalized invoice. The chart is attributed to it.",
      at: null,
      evidence: "stripe",
      facts: [
        { label: "Invoice", value: row.stripe_invoice_id ?? "—", mono: true },
        { label: "Invoice status", value: row.invoice_status ?? "—" },
        {
          label: "Invoice total",
          value: row.invoice_total != null ? money(row.invoice_total) : "—",
        },
      ],
    },
    {
      n: 6,
      title: "Fails quality audit",
      summary:
        row.reason ??
        "The buyer's quality audit rejects the coding on this chart.",
      at: row.audited_at,
      evidence: "synthetic",
      facts: [
        { label: "Audit result", value: "Failed" },
        { label: "Amount at stake", value: money(row.billable_cents) },
        { label: "Correction key", value: row.credit_key, mono: true },
      ],
    },
    {
      n: 7,
      title: "Corrected in Stripe",
      summary:
        "Because the chart was already invoiced, a credit note is issued against that invoice and the credit applied to the customer balance, where it offsets the next invoice.",
      at: row.audited_at,
      evidence: "stripe",
      facts: [
        { label: "Credit note", value: row.credit_note_id ?? "—", mono: true },
        { label: "Credit", value: `−${money(credit)}` },
        { label: "Applied to", value: "Customer balance" },
      ],
    },
  ];

  return {
    chartId: row.id,
    patientRef,
    outcome: row.outcome,
    outcomeLabel: spec.label,
    billableCents: row.billable_cents,
    creditCents: credit,
    invoiceId: row.stripe_invoice_id!,
    invoiceStatus: row.invoice_status ?? "unknown",
    invoiceTotalCents: row.invoice_total ?? 0,
    invoiceUrl: row.hosted_invoice_url,
    creditNoteId: row.credit_note_id!,
    stages,
  };
}
