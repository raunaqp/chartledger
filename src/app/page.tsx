import Link from "next/link";
import { envReport } from "@/lib/env";
import {
  ledgerSummary,
  recentActivity,
  recentFailures,
  vendorScorecard,
  listCharts,
} from "@/lib/ledger";
import { storedStripeConfig } from "@/lib/stripe-setup";
import { currentPeriod } from "@/lib/synthetic";
import { SEED_TOTAL } from "@/lib/seed";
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
import { OutcomeMix } from "@/components/outcome-mix";
import { DemoBar } from "@/components/demo-bar";
import { AuditBadge, BillingBadge, OutcomeBadge } from "@/components/status";
import { num, pct, periodLabel, relative, usd } from "@/lib/format";
import { ArrowRight } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const env = envReport();
  if (!env.databaseUrlPresent || !env.stripeKeyPresent) {
    return <GettingStarted />;
  }

  const cfg = await storedStripeConfig();
  const [allTime, thisPeriod, vendors, activity, failures, latestCharts] =
    await Promise.all([
      ledgerSummary(),
      ledgerSummary(currentPeriod()),
      vendorScorecard(),
      recentActivity(8),
      recentFailures(6),
      listCharts({ limit: 8 }),
    ]);

  const seeded = allTime.totalCharts >= SEED_TOTAL;

  return (
    <div className="space-y-6">
      <SectionTitle
        sub={`Outcome-based ledger for outsourced medical coding · current period ${periodLabel(currentPeriod())}`}
      >
        Overview
      </SectionTitle>

      <DemoBar seeded={seeded} />

      {allTime.totalCharts === 0 ? (
        <Card>
          <Empty>
            No charts in the ledger yet. Use <strong>Load demo workload</strong>{" "}
            above to bring in the seeded 2,400-chart history, then process charts
            to bill Stripe for real.
          </Empty>
        </Card>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Charts processed"
          value={num(allTime.totalCharts)}
          sub={`${num(thisPeriod.totalCharts)} this period`}
          tone="blue"
        />
        <StatCard
          label="Gross billing"
          value={usd(allTime.grossCents)}
          sub={`${usd(thisPeriod.grossCents)} this period`}
          tone="neutral"
        />
        <StatCard
          label="Quality credits"
          value={usd(allTime.creditCents)}
          sub={`${num(allTime.failedCount)} charts failed audit`}
          tone="red"
        />
        <StatCard
          label="Net payable"
          value={usd(allTime.netCents)}
          sub="Gross less quality credits"
          tone="green"
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Processing outcome distribution"
            subtitle="Every chart is priced by its coding outcome. Figures are computed from the chart ledger."
            action={
              <Link
                href="/charts"
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent-700 hover:text-accent-800"
              >
                All charts <ArrowRight className="size-3.5" />
              </Link>
            }
          />
          <OutcomeMix buckets={allTime.byOutcome} total={allTime.totalCharts} />
        </Card>

        <Card>
          <CardHeader
            title="Quality acceptance"
            subtitle="Share of processed charts that have not failed the buyer's audit."
          />
          <div className="px-5 py-4">
            <p className="text-4xl font-semibold tracking-tight text-navy-950 tnum">
              {pct(allTime.acceptanceRate, 2)}
            </p>
            <dl className="mt-4 space-y-2 text-[13px]">
              <Row label="Charts audited" value={num(allTime.auditedCount)} />
              <Row label="Audit failures" value={num(allTime.failedCount)} />
              <Row label="Credits recovered" value={usd(allTime.creditCents)} />
              <Row
                label="Withheld pre-invoice"
                value={usd(allTime.withheldCents)}
              />
            </dl>
            <Link
              href="/audits"
              className="mt-4 inline-flex items-center gap-1 text-[13px] font-semibold text-accent-700 hover:text-accent-800"
            >
              Open quality audits <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Recent chart events"
            subtitle="Chart-level ledger entries, newest first."
          />
          {latestCharts.length === 0 ? (
            <Empty>No charts processed yet.</Empty>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Chart</Th>
                  <Th>Outcome</Th>
                  <Th>Billing</Th>
                  <Th right>Amount</Th>
                </tr>
              </thead>
              <tbody>
                {latestCharts.map((c) => (
                  <tr key={c.id}>
                    <Td>
                      <Link
                        href={`/charts?q=${c.id}`}
                        className="mono text-[12px] font-medium text-accent-700 hover:underline"
                      >
                        {c.id}
                      </Link>
                      <span className="block text-[11px] text-navy-400">
                        {relative(c.processed_at)} · {c.specialty}
                      </span>
                    </Td>
                    <Td>
                      <OutcomeBadge outcome={c.outcome} />
                    </Td>
                    <Td>
                      <BillingBadge status={c.billing_status} />
                    </Td>
                    <Td right>{usd(c.billable_cents)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Recent audit failures"
            subtitle="Each failure carries its own financial correction."
          />
          {failures.length === 0 ? (
            <Empty>No audit failures recorded.</Empty>
          ) : (
            <ul className="divide-y divide-navy-100">
              {failures.map((f) => (
                <li key={f.id} className="px-5 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Mono>{f.chart_id}</Mono>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-navy-600">
                        {f.reason}
                      </p>
                    </div>
                    <span className="shrink-0 text-right">
                      <span className="block text-[13px] font-semibold text-rose-700 tnum">
                        −{usd(f.credit_cents)}
                      </span>
                      <span className="block text-[11px] text-navy-400">
                        {relative(f.created_at)}
                      </span>
                    </span>
                  </div>
                  {f.stripe_credit_note_id ? (
                    <Badge tone="green" mono className="mt-1.5">
                      {f.stripe_credit_note_id}
                    </Badge>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <Card>
        <CardHeader
          title="Vendor performance"
          subtitle="Quality-adjusted economics per India-based delivery partner."
          action={
            <Link
              href="/vendors"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent-700 hover:text-accent-800"
            >
              Full scorecard <ArrowRight className="size-3.5" />
            </Link>
          }
        />
        {vendors.every((v) => v.charts === 0) ? (
          <Empty>No vendor activity yet.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Vendor</Th>
                <Th right>Charts</Th>
                <Th right>First-pass rate</Th>
                <Th right>Credits</Th>
                <Th right>Cost / accepted chart</Th>
              </tr>
            </thead>
            <tbody>
              {vendors.map((v) => (
                <tr key={v.vendor.id}>
                  <Td>
                    <span className="block font-medium text-navy-900">
                      {v.vendor.name}
                    </span>
                    <span className="block text-[11px] text-navy-400">
                      {v.vendor.city}
                    </span>
                  </Td>
                  <Td right>{num(v.charts)}</Td>
                  <Td right>{pct(v.firstPassRate)}</Td>
                  <Td right>{usd(v.creditCents)}</Td>
                  <Td right className="font-semibold">
                    {usd(v.costPerAcceptedCents)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Activity log"
          subtitle="Ledger and Stripe reconciliation events."
          action={
            cfg.subscriptionId ? (
              <Badge tone="blue" mono>
                {cfg.subscriptionId}
              </Badge>
            ) : null
          }
        />
        {activity.length === 0 ? (
          <Empty>Nothing logged yet.</Empty>
        ) : (
          <ul className="divide-y divide-navy-100">
            {activity.map((a) => (
              <li
                key={a.id}
                className="flex items-start justify-between gap-4 px-5 py-2.5 text-[13px]"
              >
                <span className="text-navy-700">{a.message}</span>
                <span className="shrink-0 text-[11px] text-navy-400">
                  {relative(a.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-navy-500">{label}</dt>
      <dd className="font-semibold text-navy-900 tnum">{value}</dd>
    </div>
  );
}

function GettingStarted() {
  const env = envReport();
  return (
    <div className="space-y-6">
      <SectionTitle sub="ChartLedger needs two things before it can do anything real.">
        Setup required
      </SectionTitle>
      <Card className="p-6">
        <ol className="space-y-4 text-sm text-navy-700">
          <li className="flex gap-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-navy-900 text-[12px] font-semibold text-white">
              1
            </span>
            <span>
              <strong className="block text-navy-900">
                Postgres connection string
              </strong>
              Set <Mono>DATABASE_URL</Mono> — the chart ledger is persistent, not
              in-memory. {env.databaseUrlPresent ? "✓ present" : "✗ missing"}
            </span>
          </li>
          <li className="flex gap-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-navy-900 text-[12px] font-semibold text-white">
              2
            </span>
            <span>
              <strong className="block text-navy-900">Stripe test secret key</strong>
              Set <Mono>STRIPE_SECRET_KEY</Mono> to an{" "}
              <Mono>sk_test_…</Mono> key.{" "}
              {env.stripeKeyPresent ? "✓ present" : "✗ missing"}
            </span>
          </li>
        </ol>
        <p className="mt-5 text-xs text-navy-500">
          Once both are set, open{" "}
          <Link href="/settings" className="font-semibold text-accent-700 underline">
            Stripe Integration
          </Link>{" "}
          and provision the billing meters, metered prices and subscription.
        </p>
      </Card>
    </div>
  );
}
