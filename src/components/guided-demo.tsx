"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  ExternalLink,
  ChevronDown,
  FlaskConical,
  CircleCheck,
  Ban,
  LayoutDashboard,
  Play,
} from "lucide-react";
import { Card, Badge, Mono } from "@/components/ui/primitives";
import { Button } from "@/components/actions";
import { Term } from "@/components/tooltip";
import { cn } from "@/lib/cn";
import type { DemoChart, StripeEvidence } from "@/lib/demo";

const STEP_TITLES = [
  "The problem",
  "Chart processing",
  "Usage metering",
  "Invoice",
  "Quality audit",
  "Financial correction",
  "Vendor performance",
  "The complete product",
];

function usd(cents: number | null | undefined) {
  return ((cents ?? 0) / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });
}

/* ------------------------------------------------------------- provenance */

function RealStripe({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4">
      <p className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-emerald-800 uppercase">
        <CircleCheck className="size-3.5" />
        Real Stripe test-mode object
      </p>
      {children}
    </div>
  );
}

function Synthetic({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-navy-200 bg-navy-50/50 p-4">
      <p className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
        <FlaskConical className="size-3.5" />
        Synthetic demonstration record
      </p>
      {children}
    </div>
  );
}

function Simulated({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4">
      <p className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-amber-800 uppercase">
        <Ban className="size-3.5" />
        Walkthrough simulation · no Stripe objects created
      </p>
      {children}
    </div>
  );
}

/* ----------------------------------------------------------- chart record */

function ChartRow({
  chart,
  open,
  onToggle,
}: {
  chart: DemoChart;
  open: boolean;
  onToggle: () => void;
}) {
  const tone =
    chart.outcome === "auto_coded"
      ? "blue"
      : chart.outcome === "human_review"
        ? "violet"
        : "teal";
  return (
    <li className="border-b border-navy-100 last:border-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 text-left transition-colors hover:bg-navy-50/60"
      >
        <ChevronDown
          className={cn(
            "size-3.5 shrink-0 text-navy-400 transition-transform",
            open && "rotate-180",
          )}
        />
        <Mono className="shrink-0">{chart.id}</Mono>
        <Badge tone={tone}>{chart.outcomeLabel}</Badge>
        {chart.auditStatus === "failed" ? (
          <Badge tone="red">Audit failed</Badge>
        ) : null}
        <span className="ml-auto shrink-0 text-[13px] font-semibold text-navy-900 tnum">
          {usd(chart.billableCents)}
        </span>
      </button>
      {open ? (
        <div className="cl-fade grid gap-x-6 gap-y-3 bg-white px-4 pt-1 pb-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Synthetic patient ref" value={<Mono>{chart.patientRef}</Mono>} />
          <Field label="Payer" value={chart.payer} />
          <Field label="Specialty" value={chart.specialty} />
          <Field label="Codes assigned" value={`${chart.cptCount} CPT · ${chart.icdCount} ICD`} />
          <Field label="Delivery vendor" value={`${chart.vendorId} · ${chart.coderRef}`} />
          <Field
            label="Submitted"
            value={new Date(chart.processedAt).toLocaleString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
          />
          <Field label="Billing category" value={chart.outcomeLabel} />
          <Field label="Billing status" value={billingLabel(chart)} />
          <Field label="Quality audit" value={auditLabel(chart)} />
          <Field
            label="Stripe meter event"
            value={
              chart.meterEventIdentifier ? (
                <Mono>{chart.meterEventIdentifier}</Mono>
              ) : (
                "none — seeded history"
              )
            }
          />
          <Field
            label="Stripe invoice"
            value={chart.invoiceId ? <Mono>{chart.invoiceId}</Mono> : "not invoiced"}
          />
          <Field
            label="Stripe credit note"
            value={chart.creditNoteId ? <Mono>{chart.creditNoteId}</Mono> : "none"}
          />
          {chart.auditReason ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
                Audit finding
              </p>
              <p className="mt-1 text-[13px] text-rose-800">{chart.auditReason}</p>
            </div>
          ) : null}
          <p className="text-[12px] text-navy-500 italic sm:col-span-2 lg:col-span-3">
            {chart.highlight}
          </p>
        </div>
      ) : null}
    </li>
  );
}

function billingLabel(c: DemoChart) {
  if (c.billingStatus === "excluded") return "Withheld from billing";
  if (c.billingStatus === "invoiced")
    return c.invoiceId ? "Invoiced in Stripe" : "Invoiced (seeded history)";
  if (c.billingStatus === "metered") return "Metered in Stripe, awaiting invoice";
  return "Usage not yet sent";
}

function auditLabel(c: DemoChart) {
  if (c.auditStatus === "failed") return "Failed";
  if (c.auditStatus === "passed") return "Passed";
  return "Not audited";
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
        {label}
      </p>
      <div className="mt-0.5 text-[13px] text-navy-800">{value}</div>
    </div>
  );
}

function ChartList({
  charts,
  openId,
  setOpenId,
}: {
  charts: DemoChart[];
  openId: string | null;
  setOpenId: (id: string | null) => void;
}) {
  return (
    <Card className="overflow-hidden">
      <ul>
        {charts.map((c) => (
          <ChartRow
            key={c.id}
            chart={c}
            open={openId === c.id}
            onToggle={() => setOpenId(openId === c.id ? null : c.id)}
          />
        ))}
      </ul>
    </Card>
  );
}

/* --------------------------------------------------------------- the demo */

export function GuidedDemo({
  charts,
  evidence,
  rates,
  flagshipId,
}: {
  charts: DemoChart[];
  evidence: StripeEvidence;
  rates: { label: string; unitAmountCents: number; description: string; eventName: string }[];
  flagshipId?: string | null;
}) {
  const [step, setStep] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [simChart, setSimChart] = useState<string>("");
  const [simResult, setSimResult] = useState<null | {
    chart: DemoChart;
    path: "credit_note" | "meter_cancel";
  }>(null);

  const invoicedFailed = useMemo(
    () => charts.filter((c) => c.creditNoteId),
    [charts],
  );
  const cancelledFailed = useMemo(
    () => charts.filter((c) => c.meterEventStatus === "cancelled"),
    [charts],
  );
  // Only charts whose billing state the simulation can describe truthfully:
  // seeded historical rows never had a meter event, so they are excluded.
  const simCandidates = useMemo(
    () =>
      charts.filter(
        (c) => c.auditStatus !== "failed" && c.meterEventStatus !== "historical",
      ),
    [charts],
  );

  const last = STEP_TITLES.length - 1;

  function restart() {
    setStep(0);
    setOpenId(null);
    setSimChart("");
    setSimResult(null);
  }

  function runSimulation() {
    const c = simCandidates.find((x) => x.id === simChart);
    if (!c) return;
    setSimResult({
      chart: c,
      path: c.invoiceId ? "credit_note" : "meter_cancel",
    });
  }

  return (
    <div className="space-y-5">
      {/* ------------------------------------------------- progress header */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Badge tone="blue">
              Step {step + 1} of {STEP_TITLES.length}
            </Badge>
            <span className="text-[13px] font-semibold text-navy-900">
              {STEP_TITLES[step]}
            </span>
            {flagshipId && step > 0 && step < 6 ? (
              <span className="hidden text-[11px] text-navy-400 sm:inline">
                following <span className="mono">{flagshipId}</span>
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={restart} disabled={step === 0 && !simResult}>
              <RotateCcw className="size-3.5" /> Restart
            </Button>
            <Link
              href="/overview"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold text-navy-600 transition-colors hover:bg-navy-50"
            >
              <LayoutDashboard className="size-3.5" /> Exit to dashboard
            </Link>
          </div>
        </div>
        <ol className="mt-3 flex gap-1.5">
          {STEP_TITLES.map((t, i) => (
            <li key={t} className="flex-1">
              <button
                type="button"
                onClick={() => setStep(i)}
                aria-label={`Go to step ${i + 1}: ${t}`}
                aria-current={i === step ? "step" : undefined}
                className={cn(
                  "h-1.5 w-full rounded-full transition-colors",
                  i < step
                    ? "bg-accent-400"
                    : i === step
                      ? "bg-accent-600"
                      : "bg-navy-200 hover:bg-navy-300",
                )}
              />
            </li>
          ))}
        </ol>
      </Card>

      {/* ------------------------------------------------------- step body */}
      <div className="cl-fade space-y-5" key={step}>
        {step === 0 ? (
          <>
            <Prose>
              <h2>Outsourced medical coding is billed by the hour</h2>
              <p>
                US healthcare billing companies, RCM firms and clinic groups send
                their medical coding to service providers in India. Those
                contracts are priced <strong>per hour</strong> or{" "}
                <strong>per seat</strong>.
              </p>
              <p>
                So the invoice says <em>1,600 hours</em>. It does not say how many
                charts were coded, what each chart cost, which charts needed a
                senior coder, which ones failed the buyer&rsquo;s quality audit,
                or how much rework the buyer just paid for twice.
              </p>
              <p>
                <strong className="text-navy-950">
                  ChartLedger prices the outcome, not the hour.
                </strong>{" "}
                Every chart is a priced financial event metered in Stripe, and
                every quality failure carries its own financial correction.
              </p>
            </Prose>
            <div className="grid gap-4 sm:grid-cols-2">
              <Compare
                tone="bad"
                title="Hourly invoice"
                lines={["1,600 hours @ $9.25/hr", "— no chart count", "— no quality linkage", "— no rework visibility"]}
                total="$14,800.00"
              />
              <Compare
                tone="good"
                title="ChartLedger invoice"
                lines={rates.map(
                  (r) => `${r.label} @ $${(r.unitAmountCents / 100).toFixed(2)}/chart`,
                ).concat(["− quality credits for failed audits"])}
                total="priced per chart"
              />
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <Prose>
              <h2>Three coding outcomes, three prices</h2>
              <p>
                A chart arrives, gets coded, and lands in exactly one outcome.
                The outcome decides the price.
              </p>
            </Prose>
            <div className="grid gap-4 sm:grid-cols-3">
              {rates.map((r) => (
                <Card key={r.label} className="p-5">
                  <p className="text-[13px] font-semibold text-navy-900">{r.label}</p>
                  <p className="mt-1 text-2xl font-semibold tracking-tight text-navy-950 tnum">
                    ${(r.unitAmountCents / 100).toFixed(2)}
                    <span className="text-[12px] font-normal text-navy-500"> / chart</span>
                  </p>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-navy-600">
                    {r.description}
                  </p>
                </Card>
              ))}
            </div>
            <Synthetic>
              <p className="mb-3 text-[13px] text-navy-700">
                {charts.length} synthetic coding records from the ledger. Click any
                row to inspect it — patient references are generated, never real.
              </p>
              <ChartList charts={charts} openId={openId} setOpenId={setOpenId} />
            </Synthetic>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <Prose>
              <h2>Each outcome maps to a Stripe Billing Meter</h2>
              <p>
                When a chart completes, ChartLedger sends a{" "}
                <Term label="meter event">
                  A usage record sent to Stripe. Stripe aggregates meter events
                  over the billing period and prices them with the metered price
                  attached to that meter.
                </Term>{" "}
                to the meter for that outcome. The event carries the Stripe
                customer id, and its{" "}
                <Term label="identifier">
                  A unique id for the event, derived here from the chart id.
                  Stripe rejects a repeat of the same identifier, so a retry
                  cannot bill the same chart twice.
                </Term>{" "}
                is derived from the chart id — so a retry cannot double-bill.
              </p>
            </Prose>
            {evidence.configured ? (
              <RealStripe>
                <div className="overflow-x-auto">
                  <table className="w-full text-[12.5px]">
                    <thead>
                      <tr className="text-left text-[11px] tracking-wide text-navy-500 uppercase">
                        <th className="py-1.5 pr-4">Outcome</th>
                        <th className="py-1.5 pr-4">Billing meter</th>
                        <th className="py-1.5 pr-4">Event name</th>
                        <th className="py-1.5 pr-4">Metered price</th>
                        <th className="py-1.5 text-right">Charts counted by Stripe</th>
                      </tr>
                    </thead>
                    <tbody>
                      {evidence.meters.map((m) => {
                        const u = evidence.usage.find((x) => x.outcome === m.outcome);
                        return (
                          <tr key={m.outcome} className="border-t border-emerald-200/60">
                            <td className="py-2 pr-4 font-medium text-navy-900">{m.label}</td>
                            <td className="py-2 pr-4"><Mono>{m.meterId ?? "—"}</Mono></td>
                            <td className="py-2 pr-4"><Mono>{m.eventName}</Mono></td>
                            <td className="py-2 pr-4"><Mono>{m.priceId ?? "—"}</Mono></td>
                            <td className="py-2 text-right font-semibold text-navy-900 tnum">
                              {u?.usage ?? "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-[12px] text-emerald-900">
                  The rightmost column is read back out of Stripe&rsquo;s meters for
                  this customer, not computed locally.
                </p>
              </RealStripe>
            ) : (
              <NotConfigured />
            )}
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Prose>
              <h2>Usage aggregates into a real Stripe invoice</h2>
              <p>
                The three metered prices sit on one active monthly{" "}
                <Term label="subscription">
                  A Stripe subscription with three metered price items — one per
                  coding outcome. Usage accrues against it over the period.
                </Term>
                . Closing the usage period makes Stripe aggregate the meter
                events and issue a finalized invoice.
              </p>
            </Prose>
            {evidence.invoice ? (
              <RealStripe>
                <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Stripe invoice" value={<Mono>{evidence.invoice.id}</Mono>} />
                  <Field label="Status" value={<Badge tone="green">{evidence.invoice.status}</Badge>} />
                  <Field label="Invoice total" value={<strong className="tnum">{usd(evidence.invoice.total_cents)}</strong>} />
                  <Field label="Charts attributed" value={<strong className="tnum">{evidence.invoice.chart_count}</strong>} />
                  <Field label="Stripe customer" value={<Mono>{evidence.customerId ?? "—"}</Mono>} />
                  <Field label="Subscription" value={<Mono>{evidence.subscriptionId ?? "—"}</Mono>} />
                </div>
                {evidence.invoice.hosted_invoice_url ? (
                  <a
                    href={evidence.invoice.hosted_invoice_url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-emerald-800"
                  >
                    Open the actual Stripe invoice <ExternalLink className="size-3.5" />
                  </a>
                ) : null}
                <p className="mt-3 text-[12px] text-emerald-900">
                  Every chart on this invoice is traceable back to its meter event
                  identifier, and every meter event back to a chart id.
                </p>
              </RealStripe>
            ) : (
              <NotConfigured note="No finalized invoice has been generated on this deployment yet." />
            )}
            <Prose>
              <p className="text-[13px] text-navy-500">
                ChartLedger deliberately keeps three things apart and never blurs
                them: its own ledger preview, Stripe&rsquo;s computed upcoming
                invoice, and a real finalized Stripe invoice. It refuses to
                invoice at all while Stripe&rsquo;s own figure is still $0.
              </p>
            </Prose>
          </>
        ) : null}

        {step === 4 ? (
          <>
            <Prose>
              <h2>The buyer audits the work they paid for</h2>
              <p>
                US buyers audit a sample of outsourced charts. A chart fails when
                the coding does not hold up — an unsupported E/M level, a missing
                laterality modifier, incorrect diagnosis sequencing.
              </p>
              <p>
                Under an hourly contract, a failed chart is still billed in full,
                and the rework is billed again. That is the money ChartLedger
                gives back.
              </p>
            </Prose>
            {invoicedFailed.length ? (
              <Synthetic>
                <p className="mb-3 text-[13px] text-navy-700">
                  A chart that failed audit. Open it to see the finding and the
                  amount at stake.
                </p>
                <ChartList charts={invoicedFailed} openId={openId} setOpenId={setOpenId} />
              </Synthetic>
            ) : null}
            <Simulated>
              <p className="mb-3 text-[13px] text-navy-800">
                Pick a chart and simulate failing its audit — ChartLedger will
                tell you which correction applies and why.{" "}
                <strong>
                  This preview runs in your browser and creates nothing in Stripe.
                </strong>{" "}
                The live workflow on the Quality Audits page does the opposite:
                it creates real Stripe objects.
              </p>
              <ul className="mb-3 space-y-1 text-[12.5px] text-navy-700">
                <li>
                  <strong>Invoiced chart fails</strong> → a real Stripe credit note
                  is issued against that invoice.
                </li>
                <li>
                  <strong>Pre-invoice chart fails</strong> → its Stripe usage event
                  is cancelled, so it is never billed.
                </li>
                <li>
                  <strong>This walkthrough</strong> → no Stripe mutation of any kind.
                </li>
              </ul>
              <Link
                href="/audits"
                className="mb-3 inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent-700 hover:text-accent-800"
              >
                Run a live audit on the Quality Audits page{" "}
                <ArrowRight className="size-3.5" />
              </Link>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={simChart}
                  onChange={(e) => {
                    setSimChart(e.target.value);
                    setSimResult(null);
                  }}
                  className="mono w-full min-w-0 rounded-lg border border-amber-300 bg-white px-2.5 py-2 text-[12.5px] sm:w-auto text-navy-800 focus:border-accent-500 focus:ring-2 focus:ring-accent-100 focus:outline-none"
                >
                  <option value="">Select a chart…</option>
                  {simCandidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id} · {c.outcomeLabel} · {usd(c.billableCents)} ·{" "}
                      {c.invoiceId ? "already invoiced" : "not yet invoiced"}
                    </option>
                  ))}
                </select>
                <Button variant="primary" onClick={runSimulation} disabled={!simChart}>
                  Simulate audit failure
                </Button>
              </div>
              {simResult ? (
                <div className="cl-fade mt-4 rounded-lg bg-white p-4 ring-1 ring-amber-200 ring-inset">
                  <p className="text-[13px] font-semibold text-navy-900">
                    {simResult.chart.id} ·{" "}
                    {simResult.path === "credit_note"
                      ? "already invoiced"
                      : "not yet invoiced"}
                  </p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-navy-700">
                    {simResult.path === "credit_note" ? (
                      <>
                        This chart is on Stripe invoice{" "}
                        <Mono>{simResult.chart.invoiceId}</Mono>, so the real
                        application would create a{" "}
                        <strong>Stripe credit note</strong> for{" "}
                        {usd(simResult.chart.billableCents)} against that invoice
                        and apply the credit to the customer balance, where it
                        offsets the next invoice.
                      </>
                    ) : (
                      <>
                        This chart has not reached an invoice, so there is nothing
                        to credit. The real application would instead{" "}
                        <strong>cancel its Stripe meter event</strong> with a
                        meter event adjustment, so the{" "}
                        {usd(simResult.chart.billableCents)} of usage never
                        reaches an invoice at all. No credit note is created
                        against an invoice that does not exist.
                      </>
                    )}
                  </p>
                  <p className="mt-2 text-[12px] text-amber-800">
                    Preview only — nothing was sent to Stripe. Step 6 shows the
                    real Stripe objects produced when this was run for real.
                  </p>
                </div>
              ) : null}
            </Simulated>
          </>
        ) : null}

        {step === 5 ? (
          <>
            <Prose>
              <h2>Two failures, two different corrections</h2>
              <p>
                The right correction depends entirely on whether Stripe has
                already invoiced the chart. ChartLedger decides automatically.
              </p>
            </Prose>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="p-5">
                <Badge tone="green">Already invoiced</Badge>
                <p className="mt-2.5 text-[13px] leading-relaxed text-navy-700">
                  A real{" "}
                  <Term label="credit note">
                    A Stripe object that credits a finalized invoice. The amount
                    can go to the customer balance, which Stripe then applies to
                    the next invoice automatically.
                  </Term>{" "}
                  is issued against the finalized invoice, under a credit key
                  unique to that chart and audit.
                </p>
                {evidence.creditNotes.length ? (
                  <div className="mt-4">
                    <RealStripe>
                      <ul className="space-y-2.5">
                        {evidence.creditNotes.map((cn) => (
                          <li key={cn.creditNoteId} className="text-[12.5px]">
                            <Mono>{cn.creditNoteId}</Mono>
                            <span className="ml-2 font-semibold text-rose-700 tnum">
                              −{usd(cn.creditCents)}
                            </span>
                            <span className="block text-navy-600">
                              for <Mono>{cn.chartId}</Mono> — {cn.reason}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </RealStripe>
                  </div>
                ) : null}
              </Card>

              <Card className="p-5">
                <Badge tone="amber">Not yet invoiced</Badge>
                <p className="mt-2.5 text-[13px] leading-relaxed text-navy-700">
                  No invoice exists, so no credit note is created. Instead the
                  submitted usage is withdrawn with a{" "}
                  <Term label="meter event adjustment">
                    A Stripe operation that cancels a meter event already
                    accepted, so the usage is removed before it can be billed.
                  </Term>{" "}
                  — the chart never reaches an invoice.
                </p>
                {evidence.cancelledMeterEvents.length ? (
                  <div className="mt-4">
                    <RealStripe>
                      <ul className="space-y-2.5">
                        {evidence.cancelledMeterEvents.map((m) => (
                          <li key={m.chartId} className="text-[12.5px]">
                            <Mono>{m.identifier}</Mono>
                            <span className="ml-2 font-semibold text-amber-800">
                              cancelled
                            </span>
                            <span className="block text-navy-600">
                              <Mono>{m.eventName}</Mono> · {usd(m.creditCents)} of
                              usage withdrawn for <Mono>{m.chartId}</Mono>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </RealStripe>
                  </div>
                ) : (
                  <p className="mt-3 text-[12.5px] text-navy-400">
                    No cancelled meter events on this deployment yet.
                  </p>
                )}
                {cancelledFailed.length ? (
                  <p className="mt-3 text-[12px] text-navy-500">
                    Visible in the ledger as{" "}
                    <Badge tone="amber">Usage cancelled in Stripe</Badge> on{" "}
                    <Mono>{cancelledFailed[0].id}</Mono>.
                  </p>
                ) : null}
              </Card>
            </div>

            <Prose>
              <p className="text-[13px] text-navy-500">
                Neither path can run twice. A unique correction key per chart
                audit, plus a Stripe idempotency key scoped to the request, means
                a repeated failure returns the original correction rather than
                issuing a second one.
              </p>
              {flagshipId ? (
                <p className="text-[13px] text-navy-500">
                  The full lifecycle of <span className="mono">{flagshipId}</span>{" "}
                  — intake, coding, pricing, metering, invoicing, audit failure
                  and correction — is laid out below this walkthrough.
                </p>
              ) : null}
            </Prose>

            {evidence.webhookEvents.length ? (
              <RealStripe>
                <p className="mb-2 text-[12.5px] text-navy-700">
                  Stripe webhooks confirm each correction back to the ledger.
                  Signatures are verified; replayed event ids are ignored.
                </p>
                <ul className="space-y-1.5">
                  {evidence.webhookEvents.map((e) => (
                    <li key={e.id} className="text-[12.5px]">
                      <Mono>{e.id}</Mono>{" "}
                      <Badge tone="blue">{e.type}</Badge>{" "}
                      <span className="text-navy-600">{e.note}</span>
                    </li>
                  ))}
                </ul>
              </RealStripe>
            ) : null}
          </>
        ) : null}

        {step === 7 ? (
          <>
            <Prose>
              <h2>You have seen the workflows. Now see the product.</h2>
              <p>
                This walkthrough demonstrates the individual workflows — how a
                chart is priced, metered, invoiced and corrected — using real
                Stripe objects you can inspect.
              </p>
              <p>
                The recorded demo shows the <strong>complete product</strong> end
                to end in one pass: a clinical document arriving, AI-assisted
                extraction, evidence-linked coding suggestions, a human reviewer
                accepting and editing them, and the approved outcome flowing into
                outcome-based billing and financial reconciliation.
              </p>
            </Prose>
            <Card className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-xl">
                  <p className="text-[11px] font-semibold tracking-wide text-accent-700 uppercase">
                    Recorded product demo · 2 min 24 s
                  </p>
                  <h3 className="mt-1.5 text-[15px] font-semibold text-navy-950">
                    Watch ChartLedger in action
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-navy-600">
                    AI-assisted clinical chart intelligence, human quality review
                    and Stripe-powered outcome-based billing, working together.
                  </p>
                </div>
                <Link
                  href="/product-demo"
                  className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-accent-600 px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-accent-700"
                >
                  <Play className="size-4" />
                  Play the full demo
                </Link>
              </div>
              <p className="mt-4 border-t border-navy-100 pt-3 text-[12px] leading-relaxed text-navy-500">
                AI Chart Intake appears in the video in a{" "}
                <strong>controlled local environment</strong> and is disabled in
                production. Everything else is the live deployment.
              </p>
            </Card>
            <Card className="bg-navy-900 p-6 text-white">
              <p className="text-[15px] leading-relaxed font-semibold">
                &ldquo;We don&rsquo;t bill for hours. We bill for outcomes. And
                when quality fails, the financial correction happens
                automatically.&rdquo;
              </p>
            </Card>
          </>
        ) : null}

        {step === 6 ? (
          <>
            <Prose>
              <h2>Cost per accepted chart changes the ranking</h2>
              <p>
                Because every chart carries its outcome, its price and its audit
                result, ChartLedger can measure what each vendor actually costs —
                not what they quoted.
              </p>
              <p>
                The cheapest vendor per chart is often not the cheapest vendor.
                Once rework and quality credits are priced in, the ranking moves.
                That is the number an RCM operations executive buys on.
              </p>
            </Prose>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Metric label="First-pass acceptance" body="Charts coded right first time, with no escalation and no audit failure." />
              <Metric label="Rework rate" body="Escalations plus audit failures as a share of charts delivered." />
              <Metric label="Quality credits recovered" body="Money returned when the delivered work did not hold up." />
              <Metric label="Cost per accepted chart" body="Gross billed less credits, divided by charts that passed. The real unit cost." />
            </div>
            <Card className="bg-navy-900 p-6 text-white">
              <p className="text-[15px] leading-relaxed font-semibold">
                &ldquo;We don&rsquo;t bill for hours. We bill for outcomes. And
                when quality fails, the financial correction happens
                automatically.&rdquo;
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link
                  href="/vendors"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-[13px] font-semibold text-navy-900 hover:bg-navy-50"
                >
                  See the vendor scorecard <ArrowRight className="size-3.5" />
                </Link>
                <Link
                  href="/overview"
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-navy-100 ring-1 ring-navy-700 ring-inset hover:bg-navy-800"
                >
                  <LayoutDashboard className="size-3.5" /> Explore the full dashboard
                </Link>
              </div>
            </Card>
          </>
        ) : null}
      </div>

      {/* -------------------------------------------------------- controls */}
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4 [&_button]:whitespace-normal">
        <Button variant="secondary" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
          <ArrowLeft className="size-3.5" /> Back
        </Button>
        <span className="text-[12px] text-navy-400">
          {STEP_TITLES[step]} · {step + 1}/{STEP_TITLES.length}
        </span>
        {step < last ? (
          <Button variant="primary" onClick={() => setStep((s) => Math.min(last, s + 1))}>
            Next: {STEP_TITLES[step + 1]} <ArrowRight className="size-3.5" />
          </Button>
        ) : (
          <Button variant="secondary" onClick={restart}>
            <RotateCcw className="size-3.5" /> Restart demo
          </Button>
        )}
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------ small bits */

function Prose({ children }: { children: React.ReactNode }) {
  return (
    <div className="max-w-3xl space-y-3 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-navy-950 [&_p]:text-[14px] [&_p]:leading-relaxed [&_p]:text-navy-700">
      {children}
    </div>
  );
}

function Metric({ label, body }: { label: string; body: string }) {
  return (
    <Card className="p-5">
      <p className="text-[13px] font-semibold text-navy-900">{label}</p>
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-navy-600">{body}</p>
    </Card>
  );
}

function Compare({
  tone,
  title,
  lines,
  total,
}: {
  tone: "good" | "bad";
  title: string;
  lines: string[];
  total: string;
}) {
  return (
    <Card className={cn("p-5", tone === "good" && "ring-1 ring-accent-200 ring-inset")}>
      <p className="text-[13px] font-semibold text-navy-900">{title}</p>
      <ul className="mt-3 space-y-1.5">
        {lines.map((l) => (
          <li key={l} className="text-[12.5px] text-navy-600">
            {l}
          </li>
        ))}
      </ul>
      <p className="mt-3 border-t border-navy-100 pt-2.5 text-[13px] font-semibold text-navy-900">
        {total}
      </p>
    </Card>
  );
}

function NotConfigured({ note }: { note?: string }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-900">
      {note ??
        "Stripe Billing is not provisioned on this deployment, so there is no live Stripe evidence to show here."}
    </div>
  );
}
