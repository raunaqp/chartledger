import {
  localPreview,
  stripeUpcomingPreview,
  stripeMeterUsage,
  customerBalance,
} from "@/lib/billing";
import { ledgerSummary, listInvoices } from "@/lib/ledger";
import { storedStripeConfig } from "@/lib/stripe-setup";
import { currentPeriod } from "@/lib/synthetic";
import { dashboardUrl } from "@/lib/stripe";
import { envReport } from "@/lib/env";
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
  Badge,
} from "@/components/ui/primitives";
import { ActionButton } from "@/components/actions";
import { num, periodLabel, usd, dateTime } from "@/lib/format";
import { OUTCOMES } from "@/lib/pricing";
import { ExternalLink, FileText, RefreshCw, CreditCard, Upload } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const env = envReport();
  if (!env.databaseUrlPresent || !env.stripeKeyPresent) {
    return (
      <Card className="p-6 text-sm text-navy-600">
        Billing needs <Mono>DATABASE_URL</Mono> and <Mono>STRIPE_SECRET_KEY</Mono> to
        be configured.
      </Card>
    );
  }

  const period = currentPeriod();
  const cfg = await storedStripeConfig();
  const [local, summary, invoices, preview, usage, balance] = await Promise.all([
    localPreview(period),
    ledgerSummary(period),
    listInvoices(),
    stripeUpcomingPreview(),
    stripeMeterUsage(),
    customerBalance(),
  ]);

  const latest = invoices[0] ?? null;

  return (
    <div className="space-y-6">
      <SectionTitle
        sub={`Current usage period ${periodLabel(period)} · metered subscription ${cfg.subscriptionId ?? "not provisioned"}`}
      >
        Billing &amp; Invoices
      </SectionTitle>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Gross this period"
          value={usd(local.grossCents)}
          sub={`${num(summary.totalCharts)} charts processed`}
          tone="blue"
        />
        <StatCard
          label="Quality credits"
          value={usd(local.creditCents)}
          sub={`${num(summary.failedCount)} failed audits`}
          tone="red"
        />
        <StatCard
          label="Withheld pre-invoice"
          value={usd(local.withheldCents)}
          sub="Failed before any invoice existed"
          tone="slate"
        />
        <StatCard
          label="Net payable"
          value={usd(local.netCents)}
          sub="ChartLedger ledger calculation"
          tone="green"
        />
      </section>

      {/* ---------------------------------------------- actions */}
      <Card>
        <CardHeader
          title="Invoice actions"
          subtitle="Generating an invoice closes the current usage period on the Stripe subscription and finalizes the invoice Stripe issues for the metered usage."
        />
        <div className="flex flex-wrap items-start gap-4 px-5 py-4">
          <ActionButton
            endpoint="/api/billing/sync-usage"
            label="Sync usage to Stripe"
            pendingLabel="Sending meter events…"
            icon={<Upload className="size-3.5" />}
          />
          <ActionButton
            endpoint="/api/billing/invoice"
            label="Generate Stripe invoice"
            pendingLabel="Closing period in Stripe…"
            variant="primary"
            icon={<FileText className="size-3.5" />}
            confirm="This closes the current usage period on the Stripe subscription and finalizes a real Stripe invoice. Continue?"
          />
          {latest ? (
            <>
              <ActionButton
                endpoint="/api/billing/refresh"
                payload={{ invoiceId: latest.id }}
                label="Refresh from Stripe"
                pendingLabel="Refreshing…"
                icon={<RefreshCw className="size-3.5" />}
              />
              {latest.status === "open" ? (
                <ActionButton
                  endpoint="/api/billing/pay"
                  payload={{ invoiceId: latest.id }}
                  label="Attempt payment"
                  pendingLabel="Charging test card…"
                  icon={<CreditCard className="size-3.5" />}
                />
              ) : null}
            </>
          ) : null}
        </div>
        {summary.pendingMeterEvents > 0 ? (
          <p className="mx-5 mb-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200 ring-inset">
            {num(summary.pendingMeterEvents)} chart(s) in this period have not been
            accepted by Stripe yet. Sync usage before invoicing so no delivered
            chart is left off the invoice.
          </p>
        ) : null}
      </Card>

      {/* -------------------------------- local vs stripe comparison */}
      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="1 · Local invoice preview"
            subtitle="ChartLedger's own calculation from the chart ledger. Not a Stripe amount."
            action={<Badge tone="slate">Local ledger</Badge>}
          />
          <Table>
            <thead>
              <tr>
                <Th>Outcome</Th>
                <Th right>Charts</Th>
                <Th right>Rate</Th>
                <Th right>Amount</Th>
              </tr>
            </thead>
            <tbody>
              {local.lines.map((l) => (
                <tr key={l.outcome}>
                  <Td>
                    <span className="flex items-center gap-2">
                      <span
                        className="size-2.5 rounded-sm"
                        style={{ backgroundColor: OUTCOMES[l.outcome].accent }}
                      />
                      {l.label}
                    </span>
                  </Td>
                  <Td right>{num(l.quantity)}</Td>
                  <Td right>${(l.unitAmountCents / 100).toFixed(2)}</Td>
                  <Td right>{usd(l.amountCents)}</Td>
                </tr>
              ))}
              <tr className="bg-navy-50/60">
                <Td className="font-semibold">Gross</Td>
                <Td right />
                <Td right />
                <Td right className="font-semibold">
                  {usd(local.grossCents)}
                </Td>
              </tr>
              <tr>
                <Td className="text-rose-700">Quality credits</Td>
                <Td right />
                <Td right />
                <Td right className="font-semibold text-rose-700">
                  −{usd(local.creditCents)}
                </Td>
              </tr>
              <tr className="bg-navy-900 text-white">
                <Td className="font-semibold text-white">Net payable</Td>
                <Td right />
                <Td right />
                <Td right className="font-semibold text-white">
                  {usd(local.netCents)}
                </Td>
              </tr>
            </tbody>
          </Table>
        </Card>

        <Card>
          <CardHeader
            title="2 · Stripe-computed upcoming invoice"
            subtitle="Returned by Stripe for the metered subscription. Every figure below comes from Stripe."
            action={<Badge tone="blue">Stripe API</Badge>}
          />
          {!preview.ok ? (
            <div className="px-5 py-4">
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200 ring-inset">
                Stripe could not produce an upcoming invoice: {preview.error}
              </p>
            </div>
          ) : (
            <>
              <Table>
                <thead>
                  <tr>
                    <Th>Stripe line item</Th>
                    <Th right>Qty</Th>
                    <Th right>Amount</Th>
                  </tr>
                </thead>
                <tbody>
                  {preview.lines.length === 0 ? (
                    <tr>
                      <Td className="text-navy-400" >
                        No billable usage on the upcoming invoice yet.
                      </Td>
                      <Td right>—</Td>
                      <Td right>—</Td>
                    </tr>
                  ) : (
                    preview.lines.map((l, i) => (
                      <tr key={i}>
                        <Td>
                          <span className="block text-[13px]">{l.description}</span>
                          {l.priceId ? (
                            <Mono className="block text-[10.5px]">
                              {l.priceId}
                              {l.meterId ? ` · ${l.meterId}` : ""}
                            </Mono>
                          ) : null}
                        </Td>
                        <Td right>{l.quantity ?? "—"}</Td>
                        <Td right>{usd(l.amountCents)}</Td>
                      </tr>
                    ))
                  )}
                  <tr className="bg-navy-50/60">
                    <Td className="font-semibold">Stripe subtotal</Td>
                    <Td right />
                    <Td right className="font-semibold">{usd(preview.subtotalCents)}</Td>
                  </tr>
                  <tr>
                    <Td className="text-navy-600">Customer balance applied</Td>
                    <Td right />
                    <Td right>{usd(preview.startingBalanceCents)}</Td>
                  </tr>
                  <tr className="bg-navy-900 text-white">
                    <Td className="font-semibold text-white">Stripe amount due</Td>
                    <Td right />
                    <Td right className="font-semibold text-white">
                      {usd(preview.amountDueCents)}
                    </Td>
                  </tr>
                </tbody>
              </Table>
              <p className="px-5 py-3 text-[11px] text-navy-400">
                Usage period{" "}
                {preview.periodStart ? dateTime(new Date(preview.periodStart * 1000)) : "—"}{" "}
                → {preview.periodEnd ? dateTime(new Date(preview.periodEnd * 1000)) : "—"}
              </p>
            </>
          )}
        </Card>
      </section>

      {/* ----------------------------------------- meter usage */}
      <Card>
        <CardHeader
          title="Stripe meter usage (read back from Stripe)"
          subtitle="Aggregated event counts per billing meter for this customer, this month. Meter events can take up to a minute to aggregate."
        />
        <Table>
          <thead>
            <tr>
              <Th>Outcome</Th>
              <Th>Billing meter</Th>
              <Th right>Charts metered in Stripe</Th>
              <Th right>Ledger count</Th>
            </tr>
          </thead>
          <tbody>
            {usage.map((u) => {
              const ledger = summary.byOutcome.find((b) => b.outcome === u.outcome);
              return (
                <tr key={u.outcome}>
                  <Td>{u.label}</Td>
                  <Td>{u.meterId ? <Mono>{u.meterId}</Mono> : <span className="text-navy-400">not provisioned</span>}</Td>
                  <Td right>
                    {u.error ? (
                      <span className="text-[12px] text-rose-700">{u.error}</span>
                    ) : (
                      num(u.usage ?? 0)
                    )}
                  </Td>
                  <Td right>{num(ledger?.count ?? 0)}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      {/* ----------------------------------------- invoices */}
      <Card>
        <CardHeader
          title="3 · Stripe invoices"
          subtitle="Real Stripe invoice objects issued for this customer."
          action={<Badge tone="green">Stripe objects</Badge>}
        />
        {invoices.length === 0 ? (
          <Empty>
            No Stripe invoice has been generated yet. Use{" "}
            <strong>Generate Stripe invoice</strong> above.
          </Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Invoice ID</Th>
                <Th>Status</Th>
                <Th>Period</Th>
                <Th right>Charts</Th>
                <Th right>Total</Th>
                <Th right>Amount due</Th>
                <Th>Links</Th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <Td>
                    <Mono>{inv.id}</Mono>
                    <span className="block text-[11px] text-navy-400">
                      {dateTime(inv.created_at)}
                    </span>
                  </Td>
                  <Td>
                    <Badge
                      tone={
                        inv.status === "paid"
                          ? "green"
                          : inv.status === "open"
                            ? "blue"
                            : inv.status === "draft"
                              ? "amber"
                              : "slate"
                      }
                    >
                      {inv.status}
                    </Badge>
                  </Td>
                  <Td>{inv.period_label ? periodLabel(inv.period_label) : "—"}</Td>
                  <Td right>{num(inv.chart_count)}</Td>
                  <Td right>{usd(inv.total_cents)}</Td>
                  <Td right>{usd(inv.amount_due_cents)}</Td>
                  <Td>
                    <span className="flex gap-2">
                      <a
                        href={dashboardUrl(`invoices/${inv.id}`)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[12px] text-accent-700 hover:underline"
                      >
                        Dashboard <ExternalLink className="size-3" />
                      </a>
                      {inv.hosted_invoice_url ? (
                        <a
                          href={inv.hosted_invoice_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[12px] text-accent-700 hover:underline"
                        >
                          Invoice <ExternalLink className="size-3" />
                        </a>
                      ) : null}
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {/* ----------------------------------------- balance */}
      <Card>
        <CardHeader
          title="Customer balance &amp; next-invoice reconciliation"
          subtitle="Quality credits land on the Stripe customer balance and offset the next invoice automatically."
        />
        {"error" in balance ? (
          <div className="px-5 py-4">
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200 ring-inset">
              {balance.error}
            </p>
          </div>
        ) : (
          <>
            <div className="px-5 py-4">
              <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
                Stripe customer balance
              </p>
              <p className="mt-1 text-2xl font-semibold tracking-tight text-navy-950 tnum">
                {usd(balance.balanceCents)}
              </p>
              <p className="mt-1 text-xs text-navy-500">
                {balance.balanceCents < 0
                  ? "Negative balance is credit the customer holds — Stripe applies it to the next invoice."
                  : "No outstanding credit on the customer balance."}
              </p>
            </div>
            {balance.transactions.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Balance transaction</Th>
                    <Th>Type</Th>
                    <Th>Description</Th>
                    <Th right>Amount</Th>
                    <Th right>Ending balance</Th>
                  </tr>
                </thead>
                <tbody>
                  {balance.transactions.map((t) => (
                    <tr key={t.id}>
                      <Td>
                        <Mono>{t.id}</Mono>
                        <span className="block text-[11px] text-navy-400">
                          {dateTime(new Date(t.created * 1000))}
                        </span>
                      </Td>
                      <Td>
                        <Badge tone={t.amountCents < 0 ? "green" : "slate"}>{t.type}</Badge>
                      </Td>
                      <Td className="max-w-xs text-[12px]">
                        {t.description ?? "—"}
                        {t.creditNoteId ? (
                          <Mono className="block text-[10.5px]">{t.creditNoteId}</Mono>
                        ) : null}
                      </Td>
                      <Td right>{usd(t.amountCents)}</Td>
                      <Td right>{usd(t.endingBalanceCents)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <Empty>No customer balance transactions yet.</Empty>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
