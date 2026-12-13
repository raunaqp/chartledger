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

/* ------------------------------------------------- AI clinical intake */

export type ChartDocumentFormat = "ccda" | "pdf" | "text";

/** One addressable region of an uploaded document — a C-CDA section or a page. */
export interface DocumentSection {
  /** Stable handle the model is told to cite, e.g. `S3`. */
  id: string;
  label: string;
  /** 1-indexed page, when the format carries pages. */
  page: number | null;
  text: string;
}

export interface ChartDocument {
  id: string;
  filename: string;
  format: ChartDocumentFormat;
  title: string;
  byte_size: number;
  page_count: number | null;
  section_count: number;
  /** Where the synthetic document came from — shown in the UI, never blank. */
  source_label: string;
  /** Section-labelled plain text. Empty for PDFs (not locally indexable). */
  content: string;
  sections: DocumentSection[];
  /** Base64 PDF, sent to the model as a document block. Null for text formats. */
  pdf_base64: string | null;
  sha256: string;
  uploaded_at: string;
}

export type ExtractionStatus = "running" | "succeeded" | "failed";

export interface ExtractionRecord {
  id: number;
  document_id: string;
  status: ExtractionStatus;
  provider: string;
  model: string;
  /**
   * True when the row was loaded from the labelled development fixture rather
   * than produced by a model call. A fixture may never be approved into the
   * chart ledger.
   */
  is_fixture: boolean;
  attempts: number;
  error: string | null;
  payload: ClinicalExtraction | null;
  input_tokens: number | null;
  output_tokens: number | null;
  latency_ms: number | null;
  created_at: string;
}

/** How a piece of information relates to the document it came from. */
export type EvidenceBasis = "documented" | "inferred";

export interface EvidenceRef {
  quote: string;
  location: string;
}

export interface ClinicalFinding {
  name: string;
  detail: string;
  status: string;
  basis: EvidenceBasis;
  evidence: EvidenceRef[];
}

export interface MedicationFinding {
  name: string;
  dose: string;
  route: string;
  frequency: string;
  status: string;
  basis: EvidenceBasis;
  evidence: EvidenceRef[];
}

export interface LabFinding {
  test: string;
  value: string;
  unit: string;
  reference_range: string;
  abnormal_flag: string;
  collected_at: string;
  basis: EvidenceBasis;
  evidence: EvidenceRef[];
}

export interface DocumentationGap {
  category: string;
  description: string;
  why_it_matters: string;
  blocks_coding: boolean;
}

export interface AmbiguityNote {
  description: string;
  conflicting_statements: string[];
  resolution_needed: string;
}

export interface CodeSuggestion {
  code: string;
  description: string;
  supporting_text: string;
  source_location: string;
  confidence: number;
  basis: EvidenceBasis;
  rationale: string;
  ambiguity: string;
  missing_evidence: string;
}

export interface ClinicalExtraction {
  encounter: {
    encounter_date: string;
    encounter_type: string;
    setting: string;
    provider: string;
    specialty: string;
    payer: string;
    chief_complaint: string;
    evidence: EvidenceRef[];
  };
  history_of_present_illness: {
    narrative: string;
    evidence: EvidenceRef[];
  };
  relevant_medical_history: ClinicalFinding[];
  diagnoses_and_symptoms: ClinicalFinding[];
  procedures: ClinicalFinding[];
  medications: MedicationFinding[];
  laboratory_findings: LabFinding[];
  documentation_gaps: DocumentationGap[];
  ambiguities: AmbiguityNote[];
  icd10cm_suggestions: CodeSuggestion[];
  coder_notes: string;
}

export type SuggestionDecision = "pending" | "accepted" | "rejected" | "edited";

/** Whether the quoted evidence was found verbatim in the stored document. */
export type EvidenceVerification = "verified" | "not_found" | "unverifiable";

export interface SuggestionRecord {
  id: number;
  extraction_id: number;
  document_id: string;
  code: string;
  description: string;
  supporting_text: string;
  source_location: string;
  confidence: number | null;
  basis: EvidenceBasis;
  rationale: string | null;
  ambiguity: string | null;
  missing_evidence: string | null;
  evidence_verification: EvidenceVerification;
  /** Section id ChartLedger itself matched the quote to, not the model's claim. */
  verified_location: string | null;
  decision: SuggestionDecision;
  final_code: string | null;
  final_description: string | null;
  reviewer_comment: string | null;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
}

export type ReviewAction =
  | "accept"
  | "reject"
  | "edit"
  | "comment"
  | "approve"
  | "approve_preview";

export interface ReviewEvent {
  id: number;
  document_id: string;
  extraction_id: number | null;
  suggestion_id: number | null;
  action: ReviewAction;
  reviewer: string;
  comment: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
}

export interface ApprovalRecord {
  document_id: string;
  extraction_id: number;
  chart_id: string;
  outcome: Outcome;
  billable_cents: number;
  proposed_outcome: Outcome;
  reviewer: string;
  accepted_count: number;
  rejected_count: number;
  edited_count: number;
  note: string | null;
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
