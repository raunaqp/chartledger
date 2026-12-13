import { auditHistory, auditCandidates } from "@/lib/audits";
import { ledgerSummary } from "@/lib/ledger";
import { customerBalance } from "@/lib/billing";
import { dashboardUrl } from "@/lib/stripe";
import { envReport } from "@/lib/env";
import { AUDIT_REASONS } from "@/lib/synthetic";
import { OUTCOMES } from "@/lib/pricing";
import {
  Card,
  CardHeader,
  Empty,
  Mono,
  SectionTitle,
  StatCard,
  Table,
  Td,
  Th,
} from "@/components/ui/primitives";
import { AuditForm, type Candidate } from "@/components/audit-form";
import { ActionButton } from "@/components/actions";
import { CorrectionBadge, OutcomeBadge } from "@/components/status";
import { dateTime, num, pct, usd } from "@/lib/format";
import { ExternalLink, RotateCcw } from "lucide-react";
import type { Outcome } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AuditsPage() {
  const env = envReport();
  if (!env.databaseUrlPresent) {
    return (
      <Card className="p-6 text-sm text-navy-600">
        Quality audits need <Mono>DATABASE_URL</Mono> and{" "}
        <Mono>STRIPE_SECRET_KEY</Mono> to be configured.
      </Card>
    );
  }

  const [summary, history, rawCandidates, balance] = await Promise.all([
    ledgerSummary(),
    auditHistory(60),
    auditCandidates(30),
    customerBalance(),
  ]);

  const candidates: Candidate[] = rawCandidates.map((c) => ({
    id: c.id,
    outcome: c.outcome,
    outcomeLabel: OUTCOMES[c.outcome].label,
    billableLabel: usd(c.billable_cents),
    billingStatus: c.billing_status,
    invoiceId: c.stripe_invoice_id,
    vendorId: c.vendor_id,
    specialty: c.specialty,
  }));

  const creditNotesIssued = history.filter(
    (h) => h.correction_status === "credit_note_created",
  );
  const retryable = history.filter((h) => h.correction_status === "failed");

  return (
    <div className="space-y-6">
      <SectionTitle sub="Fail a chart and the matching financial correction is applied in Stripe automatically — never twice.">
        Quality Audits
      </SectionTitle>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Charts audited"
          value={num(summary.auditedCount)}
          sub={`of ${num(summary.totalCharts)} processed`}
          tone="blue"
        />
        <StatCard
          label="Audit failures"
          value={num(summary.failedCount)}
          sub={`${pct(1 - summary.acceptanceRate, 2)} failure rate`}
          tone="red"
        />
        <StatCard
          label="Quality credits"
          value={usd(summary.creditCents)}
          sub={`${num(creditNotesIssued.length)} real Stripe credit notes`}
          tone="amber"
        />
        <StatCard
          label="Customer credit held"
          value={
            "error" in balance ? "—" : usd(Math.abs(Math.min(balance.balanceCents, 0)))
          }
          sub="Offsets the next invoice"
          tone="green"
        />
      </section>

      <Card>
        <CardHeader
          title="Record an audit"
          subtitle="The correction applied depends on whether the chart has been invoiced."
        />
        <AuditForm candidates={candidates} reasons={AUDIT_REASONS} />
      </Card>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
            Not yet invoiced
          </p>
          <p className="mt-2 text-[13px] leading-relaxed text-navy-600">
            The chart is withdrawn from billable usage and its Stripe meter event
            is cancelled, so the usage never reaches an invoice. No credit note is
            created — there is no invoice to credit.
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
            Already invoiced
          </p>
          <p className="mt-2 text-[13px] leading-relaxed text-navy-600">
            A Stripe credit note is issued against the finalized invoice. The
            credit lands on the customer balance and offsets the next invoice.
          </p>
        </Card>
      </section>

      {retryable.length ? (
        <Card>
          <CardHeader
            title="Corrections needing retry"
            subtitle="These did not complete at Stripe. Retrying cannot issue a second credit."
          />
          <ul className="divide-y divide-navy-100">
            {retryable.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <Mono>{r.chart_id}</Mono>
                <span className="text-xs text-rose-700">{r.error}</span>
                <span className="ml-auto">
                  <ActionButton
                    endpoint="/api/audits/retry"
                    payload={{ chartId: r.chart_id }}
                    label="Retry correction"
                    pendingLabel="Retrying…"
                    icon={<RotateCcw className="size-3.5" />}
                  />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Audit history"
          subtitle="Every audit and the Stripe object that corrected it."
        />
        {history.length === 0 ? (
          <Empty>No audits recorded yet.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Chart</Th>
                <Th>Outcome</Th>
                <Th>Reason</Th>
                <Th>Financial correction</Th>
                <Th>Stripe credit note</Th>
                <Th right>Original</Th>
                <Th right>Credit</Th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <Td>
                    <Mono>{h.chart_id}</Mono>
                    <span className="block text-[11px] text-navy-400">
                      {dateTime(h.created_at)}
                    </span>
                  </Td>
                  <Td>
                    <OutcomeBadge outcome={h.outcome as Outcome} />
                  </Td>
                  <Td className="max-w-sm text-[12.5px] leading-relaxed">
                    {h.result === "passed" ? (
                      <span className="text-emerald-700">Passed audit</span>
                    ) : (
                      h.reason
                    )}
                  </Td>
                  <Td>
                    <CorrectionBadge status={h.correction_status} />
                    <span className="mono mt-1 block text-[10.5px] text-navy-400">
                      {h.credit_key}
                    </span>
                  </Td>
                  <Td>
                    {h.stripe_credit_note_id ? (
                      <a
                        href={dashboardUrl(`credit_notes/${h.stripe_credit_note_id}`)}
                        target="_blank"
                        rel="noreferrer"
                        className="mono inline-flex items-center gap-1 text-[11.5px] text-accent-700 hover:underline"
                      >
                        {h.stripe_credit_note_id} <ExternalLink className="size-3" />
                      </a>
                    ) : (
                      <span className="text-navy-300">—</span>
                    )}
                  </Td>
                  <Td right>{usd(h.original_cents)}</Td>
                  <Td right>
                    {h.credit_cents ? (
                      <span className="font-semibold text-rose-700">
                        −{usd(h.credit_cents)}
                      </span>
                    ) : (
                      <span className="text-navy-300">—</span>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
