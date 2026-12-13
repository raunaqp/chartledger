import { query, transaction, logActivity, getConfig } from "./db";
import { ensureVendors } from "./ledger";
import { AUDIT_REASONS, buildChart, periodOf, rng } from "./synthetic";
import type { Outcome } from "./types";

/**
 * The seeded demonstration workload described in the ChartLedger demo script:
 * 2,400 charts already delivered across three closed months
 * (1,800 auto-coded / 400 human-review / 200 missing-documentation = $12,400
 * gross), of which 90 failed the client's quality audit and attracted $450 of
 * quality credits.
 *
 * These rows are DEMONSTRATION DATA ONLY. They carry meter_event_status
 * 'historical' and no Stripe object ids — nothing here is presented as a real
 * Stripe transaction. Everything processed after seeding goes to Stripe for
 * real.
 */
export const SEED_TOTAL = 2400;
export const SEED_MIX: Record<Outcome, number> = {
  auto_coded: 1800,
  human_review: 400,
  missing_documentation: 200,
};
export const SEED_FAILED_AUDITS = 90;
export const SEED_CURRENT_PERIOD_CHARTS = 30;

const HISTORICAL_MONTHS = 3;

export interface SeedResult {
  historicalCharts: number;
  currentPeriodCharts: number;
  failedAudits: number;
  grossCents: number;
  creditCents: number;
  alreadySeeded: boolean;
}

async function chartCount(): Promise<number> {
  const rows = await query<{ c: string }>("select count(*)::text as c from charts");
  return Number(rows[0]?.c ?? 0);
}

export async function seedDemoWorkload(force = false): Promise<SeedResult> {
  const customerId = await getConfig("customer_id");
  if (!customerId) {
    throw new Error(
      "Stripe is not configured yet. Provision Stripe Billing before seeding the demonstration workload.",
    );
  }
  await ensureVendors();

  const existing = await chartCount();
  if (existing > 0 && !force) {
    return {
      historicalCharts: existing,
      currentPeriodCharts: 0,
      failedAudits: 0,
      grossCents: 0,
      creditCents: 0,
      alreadySeeded: true,
    };
  }
  if (force) {
    await query("delete from audits");
    await query("delete from charts");
    await query("delete from invoices");
    await query("delete from activity");
  }

  const r = rng(20261213);
  const now = new Date();

  // Build the exact outcome mix, then shuffle across the closed months.
  const outcomes: Outcome[] = [];
  (Object.keys(SEED_MIX) as Outcome[]).forEach((k) => {
    for (let i = 0; i < SEED_MIX[k]; i++) outcomes.push(k);
  });
  for (let i = outcomes.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [outcomes[i], outcomes[j]] = [outcomes[j], outcomes[i]];
  }

  const monthStarts: Date[] = [];
  for (let m = HISTORICAL_MONTHS; m >= 1; m--) {
    monthStarts.push(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 1)));
  }

  const drafts = outcomes.map((outcome, i) => {
    const month = monthStarts[i % monthStarts.length];
    const daysInMonth = new Date(
      Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0),
    ).getUTCDate();
    const processedAt = new Date(
      Date.UTC(
        month.getUTCFullYear(),
        month.getUTCMonth(),
        1 + Math.floor(r() * daysInMonth),
        8 + Math.floor(r() * 10),
        Math.floor(r() * 60),
      ),
    );
    return buildChart(r, `CHART-${String(i + 1).padStart(6, "0")}`, outcome, processedAt);
  });

  // Current-period charts: real billable usage awaiting submission to Stripe.
  const currentDrafts = Array.from({ length: SEED_CURRENT_PERIOD_CHARTS }, (_, i) => {
    const outcome = outcomes[i % outcomes.length];
    const processedAt = new Date(now.getTime() - (SEED_CURRENT_PERIOD_CHARTS - i) * 3_600_000);
    return buildChart(
      r,
      `CHART-${String(SEED_TOTAL + i + 1).padStart(6, "0")}`,
      outcome,
      processedAt,
    );
  });

  await transaction(async (client) => {
    const all = [
      ...drafts.map((d) => ({ d, historical: true })),
      ...currentDrafts.map((d) => ({ d, historical: false })),
    ];
    const CHUNK = 200;
    for (let i = 0; i < all.length; i += CHUNK) {
      const slice = all.slice(i, i + CHUNK);
      const values: string[] = [];
      const params: unknown[] = [];
      slice.forEach(({ d, historical }) => {
        const base = params.length;
        params.push(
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
          periodOf(d.processed_at),
          historical ? "invoiced" : "pending",
          historical ? "historical" : "not_sent",
        );
        values.push(
          `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9},$${base + 10},$${base + 11},$${base + 12},$${base + 13},'not_audited',$${base + 14})`,
        );
      });
      await client.query(
        `insert into charts (
           id, stripe_customer_id, outcome, billable_cents, specialty, payer,
           cpt_count, icd_count, vendor_id, coder_ref, processed_at, period,
           billing_status, audit_status, meter_event_status
         ) values ${values.join(",")}`,
        params,
      );
    }
  });

  /* ------------------------------------- seeded historical audit failures */
  // All 90 drawn from auto-coded charts so credits total exactly $450.
  const autoIds = drafts
    .filter((d) => d.outcome === "auto_coded")
    .map((d) => d.id);
  const failedIds: string[] = [];
  const stride = Math.floor(autoIds.length / SEED_FAILED_AUDITS);
  for (let i = 0; i < SEED_FAILED_AUDITS; i++) failedIds.push(autoIds[i * stride]);

  let creditCents = 0;
  await transaction(async (client) => {
    for (let i = 0; i < failedIds.length; i++) {
      const id = failedIds[i];
      const reason = AUDIT_REASONS[i % AUDIT_REASONS.length];
      creditCents += 500;
      await client.query(
        `update charts set audit_status = 'failed', credit_cents = 500 where id = $1`,
        [id],
      );
      await client.query(
        `insert into audits (chart_id, credit_key, result, reason, original_cents, credit_cents, correction_status)
         values ($1,$2,'failed',$3,500,500,'historical')
         on conflict (credit_key) do nothing`,
        [id, `seed:${id}`, reason],
      );
    }
    // A representative sample of passed audits, so accuracy is measurable.
    const passed = autoIds.filter((x) => !failedIds.includes(x)).slice(0, 410);
    if (passed.length) {
      await client.query(
        `update charts set audit_status = 'passed' where id = any($1::text[])`,
        [passed],
      );
    }
  });

  const grossCents =
    SEED_MIX.auto_coded * 500 +
    SEED_MIX.human_review * 800 +
    SEED_MIX.missing_documentation * 100;

  await logActivity(
    "seed",
    `Demonstration workload loaded: ${SEED_TOTAL} historical charts ($${(grossCents / 100).toLocaleString("en-US")} gross, $${(creditCents / 100).toFixed(2)} quality credits) plus ${SEED_CURRENT_PERIOD_CHARTS} current-period charts awaiting Stripe usage submission.`,
  );

  return {
    historicalCharts: SEED_TOTAL,
    currentPeriodCharts: SEED_CURRENT_PERIOD_CHARTS,
    failedAudits: SEED_FAILED_AUDITS,
    grossCents,
    creditCents,
    alreadySeeded: false,
  };
}
