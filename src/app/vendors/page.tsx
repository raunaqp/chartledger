import { vendorScorecard, monthlyTrend, ledgerSummary } from "@/lib/ledger";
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
import { num, pct, periodLabel, usd } from "@/lib/format";
import { OUTCOMES } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export default async function VendorsPage() {
  const env = envReport();
  if (!env.databaseUrlPresent) {
    return (
      <Card className="p-6 text-sm text-navy-600">
        Vendor performance needs <Mono>DATABASE_URL</Mono> to be configured.
      </Card>
    );
  }

  const [scores, trend, summary] = await Promise.all([
    vendorScorecard(),
    monthlyTrend(),
    ledgerSummary(),
  ]);

  const active = scores.filter((s) => s.charts > 0);
  const best = [...active].sort(
    (a, b) => a.costPerAcceptedCents - b.costPerAcceptedCents,
  )[0];
  const worst = [...active].sort((a, b) => b.reworkRate - a.reworkRate)[0];
  const maxGross = Math.max(1, ...trend.map((t) => t.grossCents));

  return (
    <div className="space-y-6">
      <SectionTitle sub="Quality-adjusted economics for each India-based delivery partner. Every metric is derived from the chart ledger — none are hardcoded.">
        Vendor Performance
      </SectionTitle>

      {active.length === 0 ? (
        <Card>
          <Empty>No vendor activity yet. Process charts to populate the scorecard.</Empty>
        </Card>
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Best cost per accepted chart"
              value={usd(best?.costPerAcceptedCents ?? 0)}
              sub={best?.vendor.name}
              tone="green"
            />
            <StatCard
              label="Highest rework rate"
              value={pct(worst?.reworkRate ?? 0)}
              sub={worst?.vendor.name}
              tone="red"
            />
            <StatCard
              label="Blended cost per chart"
              value={usd(
                summary.totalCharts
                  ? Math.round(summary.grossCents / summary.totalCharts)
                  : 0,
              )}
              sub="Gross ÷ charts processed"
              tone="blue"
            />
            <StatCard
              label="Credits recovered"
              value={usd(summary.creditCents)}
              sub="Returned to the buyer on quality failures"
              tone="amber"
            />
          </section>

          <Card>
            <CardHeader
              title="Vendor scorecard"
              subtitle="First-pass acceptance, coding accuracy, rework and the cost the buyer actually pays per usable chart."
              action={<Badge tone="slate">Derived from the chart ledger</Badge>}
            />
            <Table>
              <thead>
                <tr>
                  <Th>Vendor</Th>
                  <Th right>Charts</Th>
                  <Th right>First-pass</Th>
                  <Th right>Coding accuracy</Th>
                  <Th right>Rework rate</Th>
                  <Th right>Credits</Th>
                  <Th right>Cost / processed</Th>
                  <Th right>Cost / accepted</Th>
                </tr>
              </thead>
              <tbody>
                {active.map((s) => (
                  <tr key={s.vendor.id}>
                    <Td>
                      <span className="block font-medium text-navy-900">
                        {s.vendor.name}
                      </span>
                      <span className="block text-[11px] text-navy-400">
                        {s.vendor.city} · {s.vendor.coders} certified coders ·{" "}
                        <Mono>{s.vendor.id}</Mono>
                      </span>
                    </Td>
                    <Td right>{num(s.charts)}</Td>
                    <Td right>{pct(s.firstPassRate)}</Td>
                    <Td right>{pct(s.codingAccuracy, 2)}</Td>
                    <Td right>
                      <span
                        className={
                          s.reworkRate > 0.2 ? "font-semibold text-rose-700" : ""
                        }
                      >
                        {pct(s.reworkRate)}
                      </span>
                    </Td>
                    <Td right>{usd(s.creditCents)}</Td>
                    <Td right>{usd(s.costPerProcessedCents)}</Td>
                    <Td right className="font-semibold">
                      {usd(s.costPerAcceptedCents)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <p className="px-5 py-3 text-[11px] leading-relaxed text-navy-400">
              <strong>Cost per accepted chart</strong> = (gross billed − quality
              credits) ÷ charts that did not fail audit. It is the number that
              decides which vendor is actually cheaper — a low per-chart rate with a
              high rework rate is not.
            </p>
          </Card>

          <Card>
            <CardHeader
              title="Outcome-wise processing cost by vendor"
              subtitle="Where each vendor's volume sits across the three billable outcomes."
            />
            <Table>
              <thead>
                <tr>
                  <Th>Vendor</Th>
                  {Object.values(OUTCOMES).map((o) => (
                    <Th key={o.key} right>
                      {o.label} (${(o.unitAmountCents / 100).toFixed(2)})
                    </Th>
                  ))}
                  <Th right>Gross</Th>
                  <Th right>Net of credits</Th>
                </tr>
              </thead>
              <tbody>
                {active.map((s) => (
                  <tr key={s.vendor.id}>
                    <Td>{s.vendor.name}</Td>
                    <Td right>
                      {num(s.autoCoded)}
                      <span className="block text-[11px] text-navy-400">
                        {usd(s.autoCoded * 500)}
                      </span>
                    </Td>
                    <Td right>
                      {num(s.humanReview)}
                      <span className="block text-[11px] text-navy-400">
                        {usd(s.humanReview * 800)}
                      </span>
                    </Td>
                    <Td right>
                      {num(s.missingDocs)}
                      <span className="block text-[11px] text-navy-400">
                        {usd(s.missingDocs * 100)}
                      </span>
                    </Td>
                    <Td right>{usd(s.grossCents)}</Td>
                    <Td right className="font-semibold">
                      {usd(s.netCents)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>

          <Card>
            <CardHeader
              title="Monthly performance"
              subtitle="Volume, gross billing and quality credits per billing period."
            />
            <div className="space-y-3 px-5 py-4">
              {trend.map((t) => (
                <div key={t.period} className="flex items-center gap-4">
                  <span className="w-28 shrink-0 text-[12.5px] font-medium text-navy-700">
                    {periodLabel(t.period)}
                  </span>
                  <span className="relative h-5 flex-1 overflow-hidden rounded bg-navy-100">
                    <span
                      className="absolute inset-y-0 left-0 bg-accent-500"
                      style={{ width: `${(t.grossCents / maxGross) * 100}%` }}
                    />
                    {t.creditCents ? (
                      <span
                        className="absolute inset-y-0 bg-rose-500"
                        style={{
                          left: `${((t.grossCents - t.creditCents) / maxGross) * 100}%`,
                          width: `${(t.creditCents / maxGross) * 100}%`,
                        }}
                      />
                    ) : null}
                  </span>
                  <span className="w-44 shrink-0 text-right text-[12.5px] text-navy-600 tnum">
                    {num(t.charts)} charts · {usd(t.grossCents)}
                    {t.creditCents ? (
                      <span className="text-rose-700"> − {usd(t.creditCents)}</span>
                    ) : null}
                  </span>
                </div>
              ))}
            </div>
            <p className="px-5 pb-4 text-[11px] text-navy-400">
              Blue is gross billing; the red segment is the portion returned to the
              buyer as quality credits.
            </p>
          </Card>
        </>
      )}

      <p className="text-xs leading-relaxed text-navy-400">
        Vendor identities, coder references and chart contents are{" "}
        <strong>synthetic demonstration data</strong>. No real patient information
        exists anywhere in ChartLedger. The financial objects referenced on the
        Billing and Quality Audits pages are real Stripe test-mode objects.
      </p>
    </div>
  );
}
