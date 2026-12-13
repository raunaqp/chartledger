import { Badge } from "@/components/ui/primitives";
import { OUTCOMES } from "@/lib/pricing";
import type {
  AuditStatus,
  BillingStatus,
  CorrectionStatus,
  MeterEventStatus,
  Outcome,
} from "@/lib/types";

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  const spec = OUTCOMES[outcome];
  const tone =
    outcome === "auto_coded" ? "blue" : outcome === "human_review" ? "violet" : "teal";
  return <Badge tone={tone}>{spec.label}</Badge>;
}

export function BillingBadge({ status }: { status: BillingStatus }) {
  const map: Record<BillingStatus, { tone: Parameters<typeof Badge>[0]["tone"]; label: string }> = {
    pending: { tone: "amber", label: "Usage not sent" },
    metered: { tone: "blue", label: "Metered in Stripe" },
    invoiced: { tone: "green", label: "Invoiced" },
    excluded: { tone: "slate", label: "Withheld from billing" },
  };
  const v = map[status];
  return <Badge tone={v.tone}>{v.label}</Badge>;
}

export function AuditBadge({ status }: { status: AuditStatus }) {
  if (status === "failed") return <Badge tone="red">Audit failed</Badge>;
  if (status === "passed") return <Badge tone="green">Audit passed</Badge>;
  return <Badge tone="slate">Not audited</Badge>;
}

export function MeterBadge({ status }: { status: MeterEventStatus }) {
  const map: Record<MeterEventStatus, { tone: Parameters<typeof Badge>[0]["tone"]; label: string }> = {
    sent: { tone: "green", label: "Accepted by Stripe" },
    not_sent: { tone: "amber", label: "Not sent" },
    failed: { tone: "red", label: "Rejected by Stripe" },
    skipped: { tone: "slate", label: "Never billed" },
    cancelled: { tone: "amber", label: "Usage cancelled in Stripe" },
    historical: { tone: "slate", label: "Seeded demo data" },
  };
  const v = map[status];
  return <Badge tone={v.tone}>{v.label}</Badge>;
}

export function CorrectionBadge({ status }: { status: CorrectionStatus }) {
  const map: Record<CorrectionStatus, { tone: Parameters<typeof Badge>[0]["tone"]; label: string }> = {
    credit_note_created: { tone: "green", label: "Stripe credit note issued" },
    excluded_pre_invoice: { tone: "blue", label: "Withheld before invoicing" },
    historical: { tone: "slate", label: "Ledger only (seeded period)" },
    pending: { tone: "amber", label: "Correction pending" },
    failed: { tone: "red", label: "Correction failed" },
  };
  const v = map[status];
  return <Badge tone={v.tone}>{v.label}</Badge>;
}
