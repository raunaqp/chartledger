import { query, one, getConfig, logActivity, transaction } from "./db";
import { stripe, describeStripeError } from "./stripe";
import { OUTCOME_LIST, outcomeSpec } from "./pricing";
import type {
  AuditRecord,
  Chart,
  Outcome,
  Vendor,
  ActivityItem,
  InvoiceRecord,
} from "./types";
import {
  VENDORS,
  buildChart,
  currentPeriod,
  drawOutcome,
  periodOf,
  rng,
} from "./synthetic";

/* ------------------------------------------------------------- vendors */

export async function ensureVendors(): Promise<void> {
  for (const v of VENDORS) {
    await query(
      `insert into vendors (id, name, city, coders) values ($1,$2,$3,$4)
       on conflict (id) do update set name = excluded.name, city = excluded.city, coders = excluded.coders`,
      [v.id, v.name, v.city, v.coders],
    );
  }
}

export async function listVendors(): Promise<Vendor[]> {
  return query<Vendor>("select * from vendors order by id");
}

/* ------------------------------------------------------- chart numbers */

/**
 * Reserves `count` chart numbers atomically from a Postgres sequence, so two
 * concurrent "Process 10 charts" clicks can never collide on an id.
 */
async function reserveChartIds(count: number): Promise<string[]> {
  // Advance the sequence past any ids inserted explicitly by the seeder.
  await query(
    `select setval('chart_seq', greatest(
       coalesce((select max(substring(id from '[0-9]+$')::int) from charts), 0),
       (select last_value from chart_seq)
     ))`,
  );
  const rows = await query<{ n: string }>(
    `select nextval('chart_seq') as n from generate_series(1, $1)`,
    [count],
  );
  return rows.map((r) => `CHART-${String(Number(r.n)).padStart(6, "0")}`);
}

/* ------------------------------------------------------- meter events */

export interface MeterEventOutcome {
  chartId: string;
  ok: boolean;
  identifier: string;
  eventName: string;
  error?: string;
}

/**
 * Sends one real Stripe meter event for a chart.
 *
 * The `identifier` is derived from the chart id, so a retry of the same chart
 * is rejected by Stripe as a duplicate rather than billed twice. Stripe
 * enforces identifier uniqueness over a rolling window of at least 24 hours.
 */
async function sendMeterEvent(
  chart: Pick<Chart, "id" | "outcome" | "stripe_customer_id">,
): Promise<MeterEventOutcome> {
  const spec = outcomeSpec(chart.outcome);
  const identifier = `cl_${chart.id.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
  try {
    await stripe().billing.meterEvents.create({
      event_name: spec.eventName,
      payload: {
        stripe_customer_id: chart.stripe_customer_id,
        value: "1",
      },
      identifier,
      timestamp: Math.floor(Date.now() / 1000),
    });
    return { chartId: chart.id, ok: true, identifier, eventName: spec.eventName };
  } catch (err) {
    return {
      chartId: chart.id,
      ok: false,
      identifier,
      eventName: spec.eventName,
      error: describeStripeError(err),
    };
  }
}

async function recordMeterResult(r: MeterEventOutcome): Promise<void> {
  await query(
    `update charts set
       meter_event_name = $2,
       meter_event_identifier = $3,
       meter_event_status = $4,
       meter_event_error = $5,
       billing_status = case when $4 = 'sent' then 'metered' else billing_status end
     where id = $1`,
    [
      r.chartId,
      r.eventName,
      r.identifier,
      r.ok ? "sent" : "failed",
      r.error ?? null,
    ],
  );
}

/** Runs tasks with bounded concurrency — Stripe rate limits reward this. */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = cursor++;
      if (i >= items.length) return;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

/* ---------------------------------------------------- chart processing */

export interface ProcessResult {
  charts: Chart[];
  metered: number;
  meterFailures: MeterEventOutcome[];
  grossCents: number;
}

/**
 * Creates `count` synthetic coded charts and submits a real Stripe meter event
 * for each. Charts are persisted before any Stripe call, so a Stripe outage
 * leaves an auditable `pending` record rather than losing the work.
 */
export async function processCharts(
  count: number,
  opts: { outcome?: Outcome } = {},
): Promise<ProcessResult> {
  const customerId = await getConfig("customer_id");
  if (!customerId) {
    throw new Error(
      "Stripe is not configured yet. Open Settings → Stripe Integration and run Provision Stripe Billing first.",
    );
  }
  await ensureVendors();

  const ids = await reserveChartIds(count);
  const r = rng(Date.now() % 2147483647);
  const now = new Date();
  const period = periodOf(now);

  const drafts = ids.map((id, i) => {
    const outcome = opts.outcome ?? drawOutcome(r);
    const processedAt = new Date(now.getTime() + i * 37);
    return buildChart(r, id, outcome, processedAt);
  });

  const inserted = await transaction(async (client) => {
    const rows: Chart[] = [];
    for (const d of drafts) {
      const res = await client.query<Chart>(
        `insert into charts (
           id, stripe_customer_id, outcome, billable_cents, specialty, payer,
           cpt_count, icd_count, vendor_id, coder_ref, processed_at, period,
           billing_status, audit_status, meter_event_status
         ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'pending','not_audited','not_sent')
         returning *`,
        [
          d.id,
          customerId,
          d.outcome,
          d.billable_cents,
          d.specialty,
          d.payer,
          d.cpt_count,
          d.icd_count,
          d.vendor_id,
          d.coder_ref,
          d.processed_at.toISOString(),
          period,
        ],
      );
      rows.push(res.rows[0]);
    }
    return rows;
  });

  const results = await mapLimit(inserted, 5, (c) => sendMeterEvent(c));
  for (const res of results) await recordMeterResult(res);

  const failures = results.filter((x) => !x.ok);
  const grossCents = inserted.reduce((a, c) => a + c.billable_cents, 0);

  await logActivity(
    "charts_processed",
    `${inserted.length} chart${inserted.length === 1 ? "" : "s"} processed · ${results.length - failures.length} meter event${results.length - failures.length === 1 ? "" : "s"} accepted by Stripe`,
    inserted[0]?.id ?? null,
  );

  const refreshed = await query<Chart>(
    `select * from charts where id = any($1::text[]) order by processed_at`,
    [inserted.map((c) => c.id)],
  );

  return {
    charts: refreshed,
    metered: results.length - failures.length,
    meterFailures: failures,
    grossCents,
  };
}

/** Retries meter submission for any chart still sitting at not_sent/failed. */
export async function syncPendingUsage(): Promise<{
  attempted: number;
  sent: number;
  failures: MeterEventOutcome[];
}> {
  const pending = await query<Chart>(
    `select * from charts
     where meter_event_status in ('not_sent','failed')
       and billing_status <> 'excluded'
       and period = $1
     order by processed_at
     limit 200`,
    [currentPeriod()],
  );
  if (!pending.length) return { attempted: 0, sent: 0, failures: [] };

  const results = await mapLimit(pending, 5, (c) => sendMeterEvent(c));
  for (const res of results) await recordMeterResult(res);
  const failures = results.filter((x) => !x.ok);
  await logActivity(
    "usage_sync",
    `Usage sync: ${results.length - failures.length}/${pending.length} meter events accepted by Stripe`,
  );
  return { attempted: pending.length, sent: results.length - failures.length, failures };
}

/* -------------------------------------------------------------- reads */

export interface ChartFilters {
  q?: string;
  outcome?: Outcome | "all";
  audit?: "all" | "not_audited" | "passed" | "failed";
  billing?: "all" | "pending" | "metered" | "invoiced" | "excluded";
  period?: string | "all";
  limit?: number;
}

export async function listCharts(f: ChartFilters = {}): Promise<Chart[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (f.q) {
    params.push(`%${f.q.trim().toUpperCase()}%`);
    where.push(`(upper(id) like $${params.length} or upper(coder_ref) like $${params.length} or upper(specialty) like $${params.length})`);
  }
  if (f.outcome && f.outcome !== "all") {
    params.push(f.outcome);
    where.push(`outcome = $${params.length}`);
  }
  if (f.audit && f.audit !== "all") {
    params.push(f.audit);
    where.push(`audit_status = $${params.length}`);
  }
  if (f.billing && f.billing !== "all") {
    params.push(f.billing);
    where.push(`billing_status = $${params.length}`);
  }
  if (f.period && f.period !== "all") {
    params.push(f.period);
    where.push(`period = $${params.length}`);
  }
  params.push(Math.min(f.limit ?? 100, 500));
  return query<Chart>(
    `select * from charts ${where.length ? `where ${where.join(" and ")}` : ""}
     order by processed_at desc limit $${params.length}`,
    params,
  );
}

export async function countCharts(f: ChartFilters = {}): Promise<number> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (f.q) {
    params.push(`%${f.q.trim().toUpperCase()}%`);
    where.push(`(upper(id) like $${params.length} or upper(coder_ref) like $${params.length} or upper(specialty) like $${params.length})`);
  }
  if (f.outcome && f.outcome !== "all") {
    params.push(f.outcome);
    where.push(`outcome = $${params.length}`);
  }
  if (f.audit && f.audit !== "all") {
    params.push(f.audit);
    where.push(`audit_status = $${params.length}`);
  }
  if (f.billing && f.billing !== "all") {
    params.push(f.billing);
    where.push(`billing_status = $${params.length}`);
  }
  if (f.period && f.period !== "all") {
    params.push(f.period);
    where.push(`period = $${params.length}`);
  }
  const row = await one<{ c: string }>(
    `select count(*)::text as c from charts ${where.length ? `where ${where.join(" and ")}` : ""}`,
    params,
  );
  return Number(row?.c ?? 0);
}

export async function getChart(id: string): Promise<Chart | null> {
  return one<Chart>("select * from charts where upper(id) = upper($1)", [id]);
}

export async function chartAudits(id: string): Promise<AuditRecord[]> {
  return query<AuditRecord>(
    "select * from audits where chart_id = $1 order by created_at desc",
    [id],
  );
}

export async function recentActivity(limit = 12): Promise<ActivityItem[]> {
  return query<ActivityItem>(
    "select * from activity order by created_at desc limit $1",
    [limit],
  );
}

export async function recentFailures(limit = 8): Promise<
  (AuditRecord & { outcome: Outcome; vendor_id: string })[]
> {
  return query(
    `select a.*, c.outcome, c.vendor_id
     from audits a join charts c on c.id = a.chart_id
     where a.result = 'failed'
     order by a.created_at desc limit $1`,
    [limit],
  );
}

export async function listInvoices(): Promise<InvoiceRecord[]> {
  return query<InvoiceRecord>("select * from invoices order by created_at desc limit 25");
}

export async function listPeriods(): Promise<string[]> {
  const rows = await query<{ period: string }>(
    "select distinct period from charts order by period desc",
  );
  return rows.map((r) => r.period);
}

/* ------------------------------------------------------------ metrics */

export interface OutcomeBucket {
  outcome: Outcome;
  label: string;
  count: number;
  grossCents: number;
  unitAmountCents: number;
}

export interface LedgerSummary {
  totalCharts: number;
  grossCents: number;
  creditCents: number;
  withheldCents: number;
  netCents: number;
  byOutcome: OutcomeBucket[];
  auditedCount: number;
  failedCount: number;
  passedCount: number;
  acceptanceRate: number;
  pendingMeterEvents: number;
  meteredNotInvoiced: number;
  invoicedCount: number;
}

export async function ledgerSummary(period?: string): Promise<LedgerSummary> {
  const scope = period && period !== "all" ? period : null;
  const p = scope ? [scope] : [];
  const w = scope ? "where period = $1" : "";

  const rows = await query<{
    outcome: Outcome;
    count: string;
    gross: string;
  }>(
    `select outcome,
            count(*)::text as count,
            coalesce(sum(case when billing_status <> 'excluded' then billable_cents else 0 end),0)::text as gross
     from charts ${w} group by outcome`,
    p,
  );

  const totals = await one<{
    total: string;
    gross: string;
    withheld: string;
    audited: string;
    failed: string;
    passed: string;
    pending_meter: string;
    metered: string;
    invoiced: string;
  }>(
    `select count(*)::text as total,
            coalesce(sum(case when billing_status <> 'excluded' then billable_cents else 0 end),0)::text as gross,
            coalesce(sum(case when billing_status = 'excluded' then billable_cents else 0 end),0)::text as withheld,
            count(*) filter (where audit_status <> 'not_audited')::text as audited,
            count(*) filter (where audit_status = 'failed')::text as failed,
            count(*) filter (where audit_status = 'passed')::text as passed,
            count(*) filter (where meter_event_status in ('not_sent','failed'))::text as pending_meter,
            count(*) filter (where billing_status = 'metered')::text as metered,
            count(*) filter (where billing_status = 'invoiced')::text as invoiced
     from charts ${w}`,
    p,
  );

  const creditRow = await one<{ credits: string }>(
    scope
      ? `select coalesce(sum(a.credit_cents),0)::text as credits
         from audits a join charts c on c.id = a.chart_id
         where a.result = 'failed' and c.period = $1`
      : `select coalesce(sum(credit_cents),0)::text as credits from audits where result = 'failed'`,
    p,
  );

  const byOutcome: OutcomeBucket[] = OUTCOME_LIST.map((spec) => {
    const row = rows.find((r) => r.outcome === spec.key);
    return {
      outcome: spec.key,
      label: spec.label,
      count: Number(row?.count ?? 0),
      grossCents: Number(row?.gross ?? 0),
      unitAmountCents: spec.unitAmountCents,
    };
  });

  const totalCharts = Number(totals?.total ?? 0);
  const failedCount = Number(totals?.failed ?? 0);
  const grossCents = Number(totals?.gross ?? 0);
  const creditCents = Number(creditRow?.credits ?? 0);

  return {
    totalCharts,
    grossCents,
    creditCents,
    withheldCents: Number(totals?.withheld ?? 0),
    netCents: grossCents - creditCents,
    byOutcome,
    auditedCount: Number(totals?.audited ?? 0),
    failedCount,
    passedCount: Number(totals?.passed ?? 0),
    acceptanceRate: totalCharts ? (totalCharts - failedCount) / totalCharts : 1,
    pendingMeterEvents: Number(totals?.pending_meter ?? 0),
    meteredNotInvoiced: Number(totals?.metered ?? 0),
    invoicedCount: Number(totals?.invoiced ?? 0),
  };
}

/* ------------------------------------------------- vendor performance */

export interface VendorScore {
  vendor: Vendor;
  charts: number;
  autoCoded: number;
  humanReview: number;
  missingDocs: number;
  grossCents: number;
  creditCents: number;
  netCents: number;
  failed: number;
  audited: number;
  firstPassRate: number;
  reworkRate: number;
  codingAccuracy: number;
  acceptedCharts: number;
  costPerAcceptedCents: number;
  costPerProcessedCents: number;
}

export async function vendorScorecard(period?: string): Promise<VendorScore[]> {
  const scope = period && period !== "all" ? period : null;
  const p = scope ? [scope] : [];
  const w = scope ? "where c.period = $1" : "";

  const rows = await query<{
    vendor_id: string;
    name: string;
    city: string;
    coders: number;
    charts: string;
    auto_coded: string;
    human_review: string;
    missing_docs: string;
    gross: string;
    failed: string;
    audited: string;
    credits: string;
  }>(
    `select v.id as vendor_id, v.name, v.city, v.coders,
            count(c.id)::text as charts,
            count(c.id) filter (where c.outcome = 'auto_coded')::text as auto_coded,
            count(c.id) filter (where c.outcome = 'human_review')::text as human_review,
            count(c.id) filter (where c.outcome = 'missing_documentation')::text as missing_docs,
            coalesce(sum(case when c.billing_status <> 'excluded' then c.billable_cents else 0 end),0)::text as gross,
            count(c.id) filter (where c.audit_status = 'failed')::text as failed,
            count(c.id) filter (where c.audit_status <> 'not_audited')::text as audited,
            coalesce((select sum(a.credit_cents) from audits a join charts c2 on c2.id = a.chart_id
                      where c2.vendor_id = v.id and a.result = 'failed'
                      ${scope ? "and c2.period = $1" : ""}),0)::text as credits
     from vendors v left join charts c on c.vendor_id = v.id ${w}
     group by v.id, v.name, v.city, v.coders
     order by v.id`,
    p,
  );

  return rows.map((r) => {
    const charts = Number(r.charts);
    const failed = Number(r.failed);
    const audited = Number(r.audited);
    const humanReview = Number(r.human_review);
    const grossCents = Number(r.gross);
    const creditCents = Number(r.credits);
    const accepted = charts - failed;
    const netCents = grossCents - creditCents;
    return {
      vendor: { id: r.vendor_id, name: r.name, city: r.city, coders: r.coders },
      charts,
      autoCoded: Number(r.auto_coded),
      humanReview,
      missingDocs: Number(r.missing_docs),
      grossCents,
      creditCents,
      netCents,
      failed,
      audited,
      firstPassRate: charts ? (charts - humanReview - failed) / charts : 0,
      reworkRate: charts ? (humanReview + failed) / charts : 0,
      codingAccuracy: audited ? (audited - failed) / audited : 1,
      acceptedCharts: accepted,
      costPerAcceptedCents: accepted ? Math.round(netCents / accepted) : 0,
      costPerProcessedCents: charts ? Math.round(grossCents / charts) : 0,
    };
  });
}

export interface MonthlyPoint {
  period: string;
  charts: number;
  grossCents: number;
  creditCents: number;
  failed: number;
}

export async function monthlyTrend(): Promise<MonthlyPoint[]> {
  const rows = await query<{
    period: string;
    charts: string;
    gross: string;
    failed: string;
    credits: string;
  }>(
    `select c.period,
            count(*)::text as charts,
            coalesce(sum(case when c.billing_status <> 'excluded' then c.billable_cents else 0 end),0)::text as gross,
            count(*) filter (where c.audit_status = 'failed')::text as failed,
            coalesce((select sum(a.credit_cents) from audits a join charts c2 on c2.id = a.chart_id
                      where c2.period = c.period and a.result = 'failed'),0)::text as credits
     from charts c group by c.period order by c.period`,
  );
  return rows.map((r) => ({
    period: r.period,
    charts: Number(r.charts),
    grossCents: Number(r.gross),
    creditCents: Number(r.credits),
    failed: Number(r.failed),
  }));
}
