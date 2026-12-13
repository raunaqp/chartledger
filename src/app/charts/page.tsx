import Link from "next/link";
import {
  listCharts,
  countCharts,
  getChart,
  chartAudits,
  listPeriods,
  type ChartFilters as Filters,
} from "@/lib/ledger";
import { dashboardUrl } from "@/lib/stripe";
import {
  Card,
  CardHeader,
  Empty,
  Mono,
  SectionTitle,
  Table,
  Td,
  Th,
  Badge,
} from "@/components/ui/primitives";
import { ChartFilters } from "@/components/chart-filters";
import { DemoBar } from "@/components/demo-bar";
import {
  AuditBadge,
  BillingBadge,
  CorrectionBadge,
  MeterBadge,
  OutcomeBadge,
} from "@/components/status";
import { dateTime, num, periodLabel, usd } from "@/lib/format";
import { outcomeSpec } from "@/lib/pricing";
import { ExternalLink, X } from "lucide-react";
import { SEED_TOTAL } from "@/lib/seed";

export const dynamic = "force-dynamic";

export default async function ChartsPage(props: PageProps<"/charts">) {
  const sp = await props.searchParams;
  const get = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };

  const filters: Filters = {
    q: get("q"),
    outcome: (get("outcome") as Filters["outcome"]) ?? "all",
    audit: (get("audit") as Filters["audit"]) ?? "all",
    billing: (get("billing") as Filters["billing"]) ?? "all",
    period: get("period") ?? "all",
    limit: 150,
  };

  const selectedId = get("id");
  const [charts, total, periods, selected] = await Promise.all([
    listCharts(filters),
    countCharts(filters),
    listPeriods(),
    selectedId ? getChart(selectedId) : Promise.resolve(null),
  ]);
  const audits = selected ? await chartAudits(selected.id) : [];
  const seeded = (await countCharts()) >= SEED_TOTAL;

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (k === "id") continue;
    const val = Array.isArray(v) ? v[0] : v;
    if (val) qs.set(k, val);
  }

  return (
    <div className="space-y-6">
      <SectionTitle sub="Every chart is a financial event: priced by outcome, metered in Stripe, traceable to an invoice and any credit.">
        Charts
      </SectionTitle>

      <DemoBar seeded={seeded} />

      {selected ? (
        <Card className="cl-fade">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <span className="mono text-[13px]">{selected.id}</span>
                <OutcomeBadge outcome={selected.outcome} />
              </span>
            }
            subtitle={`${selected.specialty} · ${selected.payer} · ${selected.cpt_count} CPT / ${selected.icd_count} ICD codes`}
            action={
              <Link
                href={`/charts?${qs.toString()}`}
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-navy-500 hover:text-navy-800"
              >
                <X className="size-3.5" /> Close
              </Link>
            }
          />
          <div className="grid gap-x-8 gap-y-4 px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Billable amount" value={usd(selected.billable_cents)} />
            <Field
              label="Rate applied"
              value={`$${(outcomeSpec(selected.outcome).unitAmountCents / 100).toFixed(2)} per chart`}
            />
            <Field label="Processed" value={dateTime(selected.processed_at)} />
            <Field label="Billing period" value={periodLabel(selected.period)} />
            <Field label="Delivery vendor" value={`${selected.vendor_id} · ${selected.coder_ref}`} />
            <Field
              label="Stripe customer"
              value={<Mono>{selected.stripe_customer_id}</Mono>}
            />
            <Field label="Billing status" value={<BillingBadge status={selected.billing_status} />} />
            <Field label="Audit status" value={<AuditBadge status={selected.audit_status} />} />
            <Field label="Meter event" value={<MeterBadge status={selected.meter_event_status} />} />
            <Field
              label="Meter event name"
              value={selected.meter_event_name ? <Mono>{selected.meter_event_name}</Mono> : "—"}
            />
            <Field
              label="Meter event identifier"
              value={
                selected.meter_event_identifier ? (
                  <Mono>{selected.meter_event_identifier}</Mono>
                ) : (
                  "—"
                )
              }
            />
            <Field
              label="Stripe invoice"
              value={
                selected.stripe_invoice_id ? (
                  <a
                    href={dashboardUrl(`invoices/${selected.stripe_invoice_id}`)}
                    target="_blank"
                    rel="noreferrer"
                    className="mono inline-flex items-center gap-1 text-[12px] text-accent-700 hover:underline"
                  >
                    {selected.stripe_invoice_id} <ExternalLink className="size-3" />
                  </a>
                ) : selected.billing_status === "invoiced" ? (
                  <span className="text-[12px] text-navy-500">
                    Seeded historical period — no Stripe invoice
                  </span>
                ) : (
                  "—"
                )
              }
            />
            <Field
              label="Credit note"
              value={
                selected.credit_note_id ? (
                  <a
                    href={dashboardUrl(`credit_notes/${selected.credit_note_id}`)}
                    target="_blank"
                    rel="noreferrer"
                    className="mono inline-flex items-center gap-1 text-[12px] text-accent-700 hover:underline"
                  >
                    {selected.credit_note_id} <ExternalLink className="size-3" />
                  </a>
                ) : (
                  "—"
                )
              }
            />
            <Field
              label="Credit applied"
              value={selected.credit_cents ? `−${usd(selected.credit_cents)}` : "—"}
            />
          </div>

          {selected.meter_event_error ? (
            <div className="mx-5 mb-4 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200 ring-inset">
              Stripe rejected this chart&rsquo;s meter event: {selected.meter_event_error}
            </div>
          ) : null}

          <div className="border-t border-navy-100 px-5 py-4">
            <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
              Billing &amp; audit history
            </p>
            {audits.length === 0 ? (
              <p className="mt-2 text-[13px] text-navy-400">
                No audit recorded for this chart.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {audits.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-start gap-2 text-[13px]">
                    <CorrectionBadge status={a.correction_status} />
                    <span className="text-navy-700">
                      {a.result === "failed" ? "Failed" : "Passed"} ·{" "}
                      {a.reason ?? "no reason recorded"}
                    </span>
                    <span className="ml-auto shrink-0 text-[11px] text-navy-400">
                      {dateTime(a.created_at)} · credit key <Mono>{a.credit_key}</Mono>
                    </span>
                    {a.error ? (
                      <span className="w-full text-[12px] text-rose-700">{a.error}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Chart ledger"
          subtitle={`${num(total)} chart${total === 1 ? "" : "s"} match the current filters. Showing up to 150.`}
        />
        <ChartFilters periods={periods} />
        {charts.length === 0 ? (
          <Empty>No charts match these filters.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Chart ID</Th>
                <Th>Outcome</Th>
                <Th>Specialty / payer</Th>
                <Th>Vendor</Th>
                <Th>Billing</Th>
                <Th>Audit</Th>
                <Th right>Amount</Th>
                <Th right>Credit</Th>
              </tr>
            </thead>
            <tbody>
              {charts.map((c) => {
                const next = new URLSearchParams(qs.toString());
                next.set("id", c.id);
                return (
                  <tr key={c.id} className="hover:bg-navy-50/50">
                    <Td>
                      <Link
                        href={`/charts?${next.toString()}`}
                        className="mono text-[12px] font-medium text-accent-700 hover:underline"
                      >
                        {c.id}
                      </Link>
                      <span className="block text-[11px] text-navy-400">
                        {dateTime(c.processed_at)}
                      </span>
                    </Td>
                    <Td>
                      <OutcomeBadge outcome={c.outcome} />
                    </Td>
                    <Td>
                      <span className="block text-[13px]">{c.specialty}</span>
                      <span className="block text-[11px] text-navy-400">{c.payer}</span>
                    </Td>
                    <Td>
                      <Mono>{c.vendor_id}</Mono>
                    </Td>
                    <Td>
                      <BillingBadge status={c.billing_status} />
                    </Td>
                    <Td>
                      <AuditBadge status={c.audit_status} />
                    </Td>
                    <Td right>{usd(c.billable_cents)}</Td>
                    <Td right>
                      {c.credit_cents ? (
                        <span className="font-semibold text-rose-700">
                          −{usd(c.credit_cents)}
                        </span>
                      ) : (
                        <span className="text-navy-300">—</span>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <p className="text-xs text-navy-400">
        Charts numbered up to CHART-{String(SEED_TOTAL).padStart(6, "0")} are the
        seeded demonstration history and carry the{" "}
        <Badge tone="slate">Seeded demo data</Badge> meter status — they were never
        sent to Stripe. Everything processed after seeding generates real Stripe
        meter events.
      </p>
    </div>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
        {label}
      </p>
      <div className="mt-1 text-[13px] text-navy-800">{value}</div>
    </div>
  );
}
