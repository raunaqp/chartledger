export type Outcome = "auto_coded" | "human_review" | "missing_documentation";

export type BillingStatus =
  | "pending" // record exists, usage not yet sent to Stripe
  | "metered" // meter event accepted by Stripe, awaiting invoice
  | "invoiced" // included on a Stripe invoice
  | "excluded"; // withdrawn from billing before invoicing (failed audit)

export type AuditStatus = "not_audited" | "passed" | "failed";

export type MeterEventStatus =
  | "not_sent"
  | "sent"
  | "failed"
  | "skipped"
  | "cancelled" // reached Stripe, then withdrawn by a meter event adjustment
  | "historical"; // seeded prior-period demonstration data, never sent to Stripe

export type CorrectionStatus =
  | "excluded_pre_invoice" // withdrawn from billable usage before any invoice existed
  | "credit_note_created" // real Stripe credit note issued against a finalized invoice
  | "historical" // seeded prior-period correction, no Stripe object behind it
  | "pending"
  | "failed";

export interface Chart {
  id: string;
  stripe_customer_id: string;
  outcome: Outcome;
  billable_cents: number;
  specialty: string;
  payer: string;
  cpt_count: number;
  icd_count: number;
  vendor_id: string;
  coder_ref: string;
  processed_at: string;
  period: string; // YYYY-MM bucket
  billing_status: BillingStatus;
  audit_status: AuditStatus;
  meter_event_name: string | null;
  meter_event_identifier: string | null;
  meter_event_status: MeterEventStatus;
  meter_event_error: string | null;
  stripe_invoice_id: string | null;
  credit_note_id: string | null;
  credit_cents: number | null;
  created_at: string;
}

export interface AuditRecord {
  id: number;
  chart_id: string;
  credit_key: string;
  result: "failed" | "passed";
  reason: string | null;
  original_cents: number;
  credit_cents: number;
  correction_status: CorrectionStatus;
  stripe_credit_note_id: string | null;
  stripe_balance_txn_id: string | null;
  error: string | null;
  created_at: string;
}

export interface InvoiceRecord {
  id: string;
  status: string;
  total_cents: number | null;
  amount_due_cents: number | null;
  currency: string | null;
  period_label: string | null;
  hosted_invoice_url: string | null;
  pdf_url: string | null;
  chart_count: number;
  created_at: string;
  finalized_at: string | null;
  paid_at: string | null;
}

export interface Vendor {
  id: string;
  name: string;
  city: string;
  coders: number;
}

export interface ActivityItem {
  id: number;
  kind: string;
  message: string;
  ref: string | null;
  created_at: string;
}

export interface StripeConfig {
  customer_id?: string;
  subscription_id?: string;
  product_id?: string;
  meter_auto_coded?: string;
  meter_human_review?: string;
  meter_missing_documentation?: string;
  price_auto_coded?: string;
  price_human_review?: string;
  price_missing_documentation?: string;
  configured_at?: string;
}
