import Link from "next/link";
import { envReport } from "@/lib/env";
import { storedStripeConfig } from "@/lib/stripe-setup";
import { ledgerSummary } from "@/lib/ledger";
import { one } from "@/lib/db";
import { OUTCOME_LIST } from "@/lib/pricing";
import { Card, Mono, Badge } from "@/components/ui/primitives";
import { num, usd } from "@/lib/format";
import type { InvoiceRecord } from "@/lib/types";
import { Play, LayoutDashboard, Code2, CheckCircle2, Sparkles, ArrowUpRight, PlayCircle } from "lucide-react";

export const dynamic = "force-dynamic";

const REPO = "https://github.com/raunaqp/chartledger";
const ROADMAP =
  "https://github.com/raunaqp/chartledger#product-roadmap-ai-assisted-clinical-chart-intelligence";

const HOW_IT_WORKS = [
  {
    n: "01",
    title: "Charts are priced by outcome",
    body: "Each coded chart is classified auto-coded, human review or missing documentation, and priced at the contracted rate for that outcome.",
  },
  {
    n: "02",
    title: "Usage is metered in Stripe",
    body: "Every completed chart submits a meter event against the metered price for its outcome, keyed to the chart id so it cannot be billed twice.",
  },
  {
    n: "03",
    title: "Stripe issues the invoice",
    body: "Closing the usage period makes Stripe aggregate the period's meter events and issue a finalized invoice, with each chart attributed to it.",
  },
  {
    n: "04",
    title: "Quality failures are corrected automatically",
    body: "A failed audit produces a Stripe credit note if the chart was invoiced, or cancels its meter event if it was not. Never both, never twice.",
  },
];

const STRIPE_USAGE = [
  ["Billing Meters", "One meter per coding outcome, aggregating chart counts per customer."],
  ["Metered prices", "Three recurring metered prices at $5.00, $8.00 and $1.00 per chart."],
  ["Subscription", "One monthly subscription carrying all three metered price items."],
  ["Invoices", "Period close triggers aggregation and a finalized Stripe invoice."],
  ["Credit notes", "Issued against the finalized invoice, applied to the customer balance."],
  ["Meter event adjustments", "Cancel usage for a chart that fails audit before invoicing."],
];

export default async function LandingPage() {
  const env = envReport();
  let configured = false;
  let summary: Awaited<ReturnType<typeof ledgerSummary>> | null = null;
  let invoice: InvoiceRecord | null = null;

  if (env.databaseUrlPresent) {
    try {
      const cfg = await storedStripeConfig();
      configured = Boolean(cfg.customerId && cfg.subscriptionId);
      summary = await ledgerSummary();
      invoice = await one<InvoiceRecord>(
        `select * from invoices where coalesce(total_cents,0) > 0 order by created_at desc limit 1`,
      );
    } catch {
      // The status banner reports why; the page still renders.
    }
  }

  return (
    <div className="space-y-12 pb-4">
      {/* ------------------------------------------------------------ hero */}
      <section className="cl-fade pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="amber">Stripe test mode</Badge>
          <Badge tone="slate">Demonstration build</Badge>
        </div>

        <h1 className="mt-4 max-w-3xl text-3xl leading-[1.15] font-semibold tracking-tight text-navy-950 sm:text-[2.6rem]">
          Outcome-based billing for healthcare operations
        </h1>

        <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-navy-600">
          Track every coded chart, automate usage-based billing, and reconcile
          quality failures through Stripe.
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Link
            href="/demo"
            className="inline-flex items-center gap-2 rounded-lg bg-accent-600 px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-accent-700"
          >
            <Play className="size-4" />
            Explore guided demo
          </Link>
          <Link
            href="/overview"
            className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-[13px] font-semibold text-navy-700 ring-1 ring-navy-200 ring-inset transition-colors hover:bg-navy-50"
          >
            <LayoutDashboard className="size-4" />
            Explore dashboard
          </Link>
          <Link
            href="/product-demo"
            className="inline-flex items-center gap-2 px-1 py-2.5 text-[13px] font-semibold text-navy-500 transition-colors hover:text-navy-900"
          >
            <PlayCircle className="size-4" />
            Watch the demo
          </Link>
          <a
            href={REPO}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 px-1 py-2.5 text-[13px] font-semibold text-navy-500 transition-colors hover:text-navy-900"
          >
            <Code2 className="size-4" />
            View source
          </a>
          <span className="text-[12px] text-navy-400">
            7 steps · 3 minutes · no account required
          </span>
        </div>
      </section>

      {/* ------------------------------------------------------ live state */}
      {summary ? (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Figure label="Charts processed" value={num(summary.totalCharts)} />
          <Figure label="Gross billed" value={usd(summary.grossCents)} />
          <Figure label="Quality credits" value={usd(summary.creditCents)} tone="red" />
          <Figure
            label="Latest Stripe invoice"
            value={invoice ? usd(invoice.total_cents) : "—"}
            sub={invoice?.id}
          />
        </section>
      ) : null}

      {/* ----------------------------------------------------- how it works */}
      <section>
        <h2 className="text-lg font-semibold tracking-tight text-navy-950">
          How it works
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {HOW_IT_WORKS.map((s) => (
            <Card key={s.n} className="p-5">
              <p className="mono text-[11px] font-semibold text-accent-600">{s.n}</p>
              <h3 className="mt-1.5 text-[14px] font-semibold text-navy-900">
                {s.title}
              </h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-navy-600">
                {s.body}
              </p>
            </Card>
          ))}
        </div>
      </section>

      {/* -------------------------------------------------------- stripe */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-navy-950">
            Built on Stripe Billing
          </h2>
          {configured ? (
            <span className="flex items-center gap-1.5 text-[12px] text-navy-500">
              <CheckCircle2 className="size-3.5 text-emerald-600" />
              Provisioned on this deployment
            </span>
          ) : null}
        </div>
        <Card className="mt-4 divide-y divide-navy-100">
          <dl className="grid gap-x-8 gap-y-5 p-6 sm:grid-cols-2 lg:grid-cols-3">
            {STRIPE_USAGE.map(([title, body]) => (
              <div key={title}>
                <dt className="text-[13px] font-semibold text-navy-900">{title}</dt>
                <dd className="mt-1 text-[12.5px] leading-relaxed text-navy-600">
                  {body}
                </dd>
              </div>
            ))}
          </dl>
          <p className="px-6 py-4 text-[12px] text-navy-500">
            Contracted rates:{" "}
            {OUTCOME_LIST.map(
              (o) => `${o.label} $${(o.unitAmountCents / 100).toFixed(2)}`,
            ).join(" · ")}
          </p>
        </Card>
      </section>

      {/* ------------------------------------------------------- roadmap */}
      <section>
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="size-4 text-accent-600" />
                <h2 className="text-[15px] font-semibold tracking-tight text-navy-950">
                  Coming next: AI-assisted clinical chart intelligence
                </h2>
                <Badge tone="slate">Planned · under development</Badge>
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-navy-600">
                Moving upstream from financial reconciliation into chart intake:
                synthetic chart ingestion, AI-assisted extraction, evidence-linked
                ICD-10-CM suggestions, and human review — with only reviewer-approved
                outcomes entering the billing workflow described above.
              </p>
            </div>
            <a
              href={ROADMAP}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-[13px] font-semibold text-navy-700 ring-1 ring-navy-200 ring-inset transition-colors hover:bg-navy-50"
            >
              Read the roadmap
              <ArrowUpRight className="size-3.5" />
            </a>
          </div>
          <p className="mt-3 text-[11.5px] text-navy-400">
            Not part of the current working demo. Synthetic charts only — no patient
            information. AI suggestions are proposals, never authoritative coding
            decisions, and human review is required before a chart is billable.
          </p>
        </Card>
      </section>

      {/* ---------------------------------------------------- disclosure */}
      <section>
        <Card className="border-amber-200 bg-amber-50/60 p-5">
          <h2 className="text-[13px] font-semibold text-amber-900">
            Test mode disclosure
          </h2>
          <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-amber-900/90">
            ChartLedger runs entirely in Stripe <strong>test mode</strong> and is a
            demonstration build, not a production healthcare billing deployment. All
            chart records, patient references, vendors and coder identifiers are
            synthetic — no patient information exists anywhere in this application.
            Stripe customers, meters, prices, subscriptions, invoices and credit
            notes are real test-mode objects created by this app.
          </p>
        </Card>
      </section>
    </div>
  );
}

function Figure({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string | null;
  tone?: "red";
}) {
  return (
    <Card className="p-5">
      <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
        {label}
      </p>
      <p
        className={`mt-2 text-2xl font-semibold tracking-tight tnum ${
          tone === "red" ? "text-rose-700" : "text-navy-950"
        }`}
      >
        {value}
      </p>
      {sub ? <Mono className="mt-1 block truncate text-[10.5px]">{sub}</Mono> : null}
    </Card>
  );
}
