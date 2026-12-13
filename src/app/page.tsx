import Link from "next/link";
import { envReport } from "@/lib/env";
import { storedStripeConfig } from "@/lib/stripe-setup";
import { ledgerSummary } from "@/lib/ledger";
import { one } from "@/lib/db";
import { OUTCOME_LIST } from "@/lib/pricing";
import { Card, Mono, Badge } from "@/components/ui/primitives";
import { num, usd } from "@/lib/format";
import type { InvoiceRecord } from "@/lib/types";
import {
  ArrowRight,
  Play,
  LayoutDashboard,
  Gauge,
  ReceiptText,
  ShieldAlert,
  RefreshCcw,
  Building2,
  FileStack,
  CheckCircle2,
} from "lucide-react";

export const dynamic = "force-dynamic";

const STEPS = [
  { n: 1, label: "Chart processing", icon: FileStack },
  { n: 2, label: "Stripe usage meters", icon: Gauge },
  { n: 3, label: "Invoice generation", icon: ReceiptText },
  { n: 4, label: "Quality audit", icon: ShieldAlert },
  { n: 5, label: "Automatic financial correction", icon: RefreshCcw },
  { n: 6, label: "Vendor performance", icon: Building2 },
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
      // Landing page still renders without the ledger; the banner reports why.
    }
  }

  return (
    <div className="space-y-10">
      {/* ------------------------------------------------------------ hero */}
      <section className="cl-fade">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold tracking-[0.14em] text-navy-500 uppercase">
            ChartLedger
          </span>
          <Badge tone="amber">Stripe Test Mode</Badge>
          <Badge tone="slate">Hackathon demo</Badge>
        </div>

        <h1 className="mt-4 text-3xl leading-[1.15] font-semibold tracking-tight text-navy-950 sm:text-4xl">
          Every chart has a price.
          <br />
          <span className="text-accent-700">Every quality failure has a credit.</span>
        </h1>

        <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-navy-600">
          Outcome-based billing and quality reconciliation for cross-border
          healthcare operations. US healthcare billing companies pay per coded
          chart, priced by coding outcome — and when a chart fails their quality
          audit, the financial correction happens in Stripe automatically.
        </p>
      </section>

      {/* ------------------------------------------------------- entry CTAs */}
      <section className="grid gap-4 lg:grid-cols-5">
        <Card className="relative overflow-hidden p-6 lg:col-span-3">
          <span className="absolute inset-x-0 top-0 h-0.5 bg-accent-500" />
          <p className="text-[11px] font-semibold tracking-wide text-accent-700 uppercase">
            Experience ChartLedger in 3 minutes
          </p>
          <h2 className="mt-2 text-lg font-semibold tracking-tight text-navy-950">
            See how a completed chart becomes a metered Stripe event, an invoice
            and a quality-linked credit
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-navy-600">
            A guided, self-explanatory walkthrough. Every Stripe object it shows
            you is a real test-mode object created by this application —
            inspected read-only. Nothing you click in the walkthrough bills
            anyone.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Link
              href="/demo"
              className="inline-flex items-center gap-2 rounded-lg bg-accent-600 px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-accent-700"
            >
              <Play className="size-4" />
              Explore Guided Demo
            </Link>
            <Link
              href="/overview"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-[13px] font-semibold text-navy-700 ring-1 ring-navy-200 ring-inset transition-colors hover:bg-navy-50"
            >
              <LayoutDashboard className="size-4" />
              Explore Dashboard
            </Link>
            <span className="text-[12px] text-navy-400">No account required</span>
          </div>
        </Card>

        <Card className="p-6 lg:col-span-2">
          <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
            Explore the workflow
          </p>
          <p className="mt-1 text-[12px] text-navy-400">7 steps · 3 min</p>
          <ol className="mt-4 space-y-2.5">
            {STEPS.map(({ n, label, icon: Icon }) => (
              <li key={n} className="flex items-center gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-md bg-navy-50 text-[11px] font-semibold text-navy-600">
                  {n}
                </span>
                <Icon className="size-3.5 shrink-0 text-navy-400" />
                <span className="text-[13px] text-navy-800">{label}</span>
              </li>
            ))}
          </ol>
          <Link
            href="/demo"
            className="mt-5 inline-flex items-center gap-1 text-[13px] font-semibold text-accent-700 hover:text-accent-800"
          >
            Start the walkthrough <ArrowRight className="size-3.5" />
          </Link>
        </Card>
      </section>

      {/* ------------------------------------------------------- live state */}
      {summary ? (
        <section>
          <p className="mb-3 text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
            Live ledger · this deployment
          </p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Figure label="Charts in the ledger" value={num(summary.totalCharts)} />
            <Figure label="Gross billed" value={usd(summary.grossCents)} />
            <Figure label="Quality credits" value={usd(summary.creditCents)} tone="red" />
            <Figure
              label="Finalized Stripe invoice"
              value={invoice ? usd(invoice.total_cents) : "—"}
              sub={invoice ? invoice.id : "none generated yet"}
              mono={Boolean(invoice)}
            />
          </div>
        </section>
      ) : null}

      {/* -------------------------------------------- how stripe powers this */}
      <section>
        <p className="mb-3 text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
          How Stripe powers ChartLedger
        </p>
        <Card className="divide-y divide-navy-100">
          <div className="grid gap-x-8 gap-y-5 p-6 sm:grid-cols-2 lg:grid-cols-3">
            <Explain
              title="Billing Meters"
              body="One meter per coding outcome. Each completed chart submits a meter event keyed to the Stripe customer."
            />
            <Explain
              title="Metered prices"
              body="Three recurring metered prices — $5.00, $8.00 and $1.00 per chart — attached to those meters."
            />
            <Explain
              title="Subscription"
              body="One active monthly subscription carrying all three metered price items for the US buyer."
            />
            <Explain
              title="Invoices"
              body="Closing the usage period makes Stripe aggregate the meter events and issue a real, finalized invoice."
            />
            <Explain
              title="Credit notes"
              body="A chart that fails audit after invoicing gets a real Stripe credit note, applied to the customer balance."
            />
            <Explain
              title="Meter event adjustments"
              body="A chart that fails audit before invoicing has its meter event cancelled, so the usage never reaches an invoice."
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-6 py-4 text-[12px] text-navy-500">
            <span className="flex items-center gap-1.5">
              {configured ? (
                <>
                  <CheckCircle2 className="size-3.5 text-emerald-600" />
                  Stripe Billing provisioned on this deployment
                </>
              ) : (
                "Stripe Billing is not provisioned on this deployment yet"
              )}
            </span>
            <span>
              Rates:{" "}
              {OUTCOME_LIST.map(
                (o) => `${o.label} $${(o.unitAmountCents / 100).toFixed(2)}`,
              ).join(" · ")}
            </span>
          </div>
        </Card>
      </section>

      <p className="max-w-3xl text-xs leading-relaxed text-navy-400">
        ChartLedger is a Stripe <strong>test-mode</strong> hackathon
        demonstration, not a production healthcare billing deployment. All chart
        records, patient references, vendors and coder identifiers are
        synthetic. No protected health information exists anywhere in this
        application. Stripe customers, meters, prices, subscriptions, invoices
        and credit notes are real test-mode objects created by this app.
      </p>
    </div>
  );
}

function Figure({
  label,
  value,
  sub,
  tone,
  mono,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "red";
  mono?: boolean;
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
      {sub ? (
        mono ? (
          <Mono className="mt-1 block text-[10.5px]">{sub}</Mono>
        ) : (
          <p className="mt-1 text-xs text-navy-500">{sub}</p>
        )
      ) : null}
    </Card>
  );
}

function Explain({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <p className="text-[13px] font-semibold text-navy-900">{title}</p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-navy-600">{body}</p>
    </div>
  );
}
