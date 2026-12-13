import type Stripe from "stripe";
import { stripe, describeStripeError } from "./stripe";
import { getConfig, query, one, logActivity, setConfig } from "./db";
import { OUTCOME_LIST, outcomeSpec } from "./pricing";
import { currentPeriod } from "./synthetic";
import { ledgerSummary } from "./ledger";
import type { InvoiceRecord, Outcome } from "./types";

/* --------------------------------------------------- local ledger view */

export interface LocalPreviewLine {
  outcome: Outcome;
  label: string;
  quantity: number;
  unitAmountCents: number;
  amountCents: number;
}

export interface LocalPreview {
  period: string;
  lines: LocalPreviewLine[];
  grossCents: number;
  creditCents: number;
  withheldCents: number;
  netCents: number;
  pendingMeterEvents: number;
}

/**
 * ChartLedger's own calculation from the chart ledger. This is a LOCAL
 * PREVIEW — it is never presented as a Stripe-generated amount.
 */
export async function localPreview(period = currentPeriod()): Promise<LocalPreview> {
  const summary = await ledgerSummary(period);
  const lines: LocalPreviewLine[] = summary.byOutcome.map((b) => ({
    outcome: b.outcome,
    label: b.label,
    quantity: b.count,
    unitAmountCents: b.unitAmountCents,
    amountCents: b.grossCents,
  }));
  return {
    period,
    lines,
    grossCents: summary.grossCents,
    creditCents: summary.creditCents,
    withheldCents: summary.withheldCents,
    netCents: summary.netCents,
    pendingMeterEvents: summary.pendingMeterEvents,
  };
}

/* ------------------------------------------- Stripe-computed preview */

export interface StripePreviewLine {
  description: string;
  quantity: number | null;
  amountCents: number;
  priceId: string | null;
  meterId: string | null;
  outcome: Outcome | null;
}

export interface StripePreview {
  ok: true;
  subtotalCents: number;
  totalCents: number;
  amountDueCents: number;
  startingBalanceCents: number;
  endingBalanceCents: number;
  currency: string;
  periodStart: number | null;
  periodEnd: number | null;
  lines: StripePreviewLine[];
}

export type StripePreviewResult = StripePreview | { ok: false; error: string };

function outcomeForPrice(priceId: string | null, priceMap: Record<string, string>) {
  if (!priceId) return null;
  const hit = Object.entries(priceMap).find(([, v]) => v === priceId);
  return (hit?.[0] as Outcome | undefined) ?? null;
}

/**
 * Asks Stripe to compute the upcoming invoice for the metered subscription.
 * Every number here comes back from Stripe, not from our ledger.
 */
export async function stripeUpcomingPreview(): Promise<StripePreviewResult> {
  const customerId = await getConfig("customer_id");
  const subscriptionId = await getConfig("subscription_id");
  if (!customerId || !subscriptionId) {
    return { ok: false, error: "Stripe Billing is not provisioned yet." };
  }
  const priceMap: Record<string, string> = {};
  for (const spec of OUTCOME_LIST) {
    const id = await getConfig(spec.priceConfigKey);
    if (id) priceMap[spec.key] = id;
  }
  try {
    const preview = await stripe().invoices.createPreview({
      customer: customerId,
      subscription: subscriptionId,
    });
    // price -> meter mapping comes from our own provisioning record; the
    // invoice line only carries the price id in this API version.
    const meterByPrice: Record<string, string> = {};
    for (const spec of OUTCOME_LIST) {
      const priceId = await getConfig(spec.priceConfigKey);
      const meterId = await getConfig(spec.meterConfigKey);
      if (priceId && meterId) meterByPrice[priceId] = meterId;
    }
    return {
      ok: true,
      subtotalCents: preview.subtotal ?? 0,
      totalCents: preview.total ?? 0,
      amountDueCents: preview.amount_due ?? 0,
      startingBalanceCents: preview.starting_balance ?? 0,
      endingBalanceCents: preview.ending_balance ?? 0,
      currency: (preview.currency ?? "usd").toUpperCase(),
      periodStart: preview.period_start ?? null,
      periodEnd: preview.period_end ?? null,
      lines: preview.lines.data.map((l) => {
        const rawPrice = l.pricing?.price_details?.price;
        const priceId =
          typeof rawPrice === "string" ? rawPrice : (rawPrice?.id ?? null);
        return {
          description: l.description ?? "Metered usage",
          quantity: l.quantity ?? null,
          amountCents: l.amount ?? 0,
          priceId,
          meterId: priceId ? (meterByPrice[priceId] ?? null) : null,
          outcome: outcomeForPrice(priceId, priceMap),
        };
      }),
    };
  } catch (err) {
    return { ok: false, error: describeStripeError(err) };
  }
}

/* --------------------------------------------------- real invoicing */

async function persistInvoice(inv: Stripe.Invoice, chartCount: number) {
  await query(
    `insert into invoices (id, status, total_cents, amount_due_cents, currency,
                           period_label, hosted_invoice_url, pdf_url, chart_count,
                           finalized_at, paid_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     on conflict (id) do update set
       status = excluded.status,
       total_cents = excluded.total_cents,
       amount_due_cents = excluded.amount_due_cents,
       hosted_invoice_url = coalesce(excluded.hosted_invoice_url, invoices.hosted_invoice_url),
       pdf_url = coalesce(excluded.pdf_url, invoices.pdf_url),
       chart_count = greatest(excluded.chart_count, invoices.chart_count),
       finalized_at = coalesce(excluded.finalized_at, invoices.finalized_at),
       paid_at = coalesce(excluded.paid_at, invoices.paid_at)`,
    [
      inv.id,
      inv.status ?? "draft",
      inv.total ?? null,
      inv.amount_due ?? null,
      inv.currency ?? "usd",
      inv.period_start
        ? new Date(inv.period_start * 1000).toISOString().slice(0, 7)
        : currentPeriod(),
      inv.hosted_invoice_url ?? null,
      inv.invoice_pdf ?? null,
      chartCount,
      inv.status_transitions?.finalized_at
        ? new Date(inv.status_transitions.finalized_at * 1000).toISOString()
        : null,
      inv.status_transitions?.paid_at
        ? new Date(inv.status_transitions.paid_at * 1000).toISOString()
        : null,
    ],
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface GenerateInvoiceResult {
  invoiceId: string;
  status: string;
  totalCents: number;
  amountDueCents: number;
  hostedInvoiceUrl: string | null;
  pdfUrl: string | null;
  chartsAttached: number;
  warning?: string;
}

/**
 * Closes the current usage period on the Stripe subscription and returns the
 * invoice Stripe issues for the metered usage recorded so far.
 *
 * Resetting `billing_cycle_anchor` to `now` is the supported way to bill a
 * metered subscription mid-cycle: Stripe ends the current period immediately
 * and issues an invoice for the usage in it.
 */
export async function generateInvoice(): Promise<GenerateInvoiceResult> {
  const customerId = await getConfig("customer_id");
  const subscriptionId = await getConfig("subscription_id");
  if (!customerId || !subscriptionId) {
    throw new Error(
      "Stripe Billing is not provisioned. Run Provision Stripe Billing in Settings first.",
    );
  }

  const summary = await ledgerSummary(currentPeriod());
  if (summary.pendingMeterEvents > 0) {
    throw new Error(
      `${summary.pendingMeterEvents} chart(s) in this period have not been accepted by Stripe yet. Run "Sync usage to Stripe" on the Billing page before invoicing, so no delivered chart is left off the invoice.`,
    );
  }
  if (summary.meteredNotInvoiced === 0) {
    throw new Error(
      "There is no un-invoiced metered usage in the current period. Process charts first.",
    );
  }

  // Stripe aggregates meter events asynchronously. Closing the period before
  // that lands produces a $0 invoice, so require Stripe's own computed figure
  // to be non-zero first rather than guessing from the local ledger.
  const pre = await stripe().invoices.createPreview({
    customer: customerId,
    subscription: subscriptionId,
  });
  if ((pre.total ?? 0) <= 0) {
    throw new Error(
      "Stripe has not aggregated the submitted usage into billable amounts yet — its upcoming invoice is still $0. Meter events can take up to a minute to aggregate. Wait until the Stripe-computed upcoming invoice on this page shows a non-zero amount, then generate the invoice.",
    );
  }

  const before = Math.floor(Date.now() / 1000) - 5;

  await stripe().subscriptions.update(subscriptionId, {
    // API version 2026-11-18 takes this as an object, not a bare string.
    billing_cycle_anchor: { type: "now" },
    proration_behavior: "none",
  });

  // Stripe issues the invoice asynchronously; poll briefly for it.
  let invoice: Stripe.Invoice | null = null;
  for (let attempt = 0; attempt < 8 && !invoice; attempt++) {
    const list = await stripe().invoices.list({ customer: customerId, limit: 5 });
    invoice =
      list.data.find((i) => (i.created ?? 0) >= before && (i.total ?? 0) !== 0) ??
      list.data.find((i) => (i.created ?? 0) >= before) ??
      null;
    if (!invoice) await sleep(1200);
  }
  if (!invoice || !invoice.id) {
    throw new Error(
      "Stripe did not return an invoice for the closed period within 10 seconds. Check the Stripe dashboard before retrying — do not re-run blindly, usage may already be invoiced.",
    );
  }

  // Finalize so a real, immutable Stripe invoice exists (credit notes require it).
  if (invoice.status === "draft") {
    try {
      invoice = await stripe().invoices.finalizeInvoice(invoice.id, {
        auto_advance: true,
      });
    } catch (err) {
      await persistInvoice(invoice, 0);
      throw new Error(`Invoice ${invoice.id} created but could not be finalized: ${describeStripeError(err)}`);
    }
  }

  // Never attribute delivered charts to an invoice that billed nothing: that
  // would mark them settled while Stripe charged $0 for them.
  if ((invoice.total ?? 0) === 0) {
    await persistInvoice(invoice, 0);
    await logActivity(
      "invoice",
      `Stripe invoice ${invoice.id} closed the period with a $0 total — no charts were attributed to it`,
      invoice.id,
    );
    throw new Error(
      `Stripe closed the period and issued invoice ${invoice.id}, but its total is $0, so no charts were attributed to it and nothing is marked as billed. This happens when the period being closed contained no aggregated usage. The usage is still recorded against the subscription's new period — check the Stripe-computed upcoming invoice above, then generate again once it shows a non-zero amount.`,
    );
  }

  const attached = await query<{ id: string }>(
    `update charts set billing_status = 'invoiced', stripe_invoice_id = $1
     where billing_status = 'metered' and period = $2 returning id`,
    [invoice.id, currentPeriod()],
  );

  await persistInvoice(invoice, attached.length);
  await setConfig("latest_invoice_id", invoice.id);
  await logActivity(
    "invoice",
    `Stripe invoice ${invoice.id} ${invoice.status} · ${attached.length} charts attributed · total $${((invoice.total ?? 0) / 100).toFixed(2)}`,
    invoice.id,
  );

  const warning =
    (invoice.total ?? 0) === 0
      ? "Stripe returned a $0 invoice. Meter events can take up to a minute to aggregate into billable usage — wait and use Refresh from Stripe, or check the meter event status on this page."
      : undefined;

  return {
    invoiceId: invoice.id,
    status: invoice.status ?? "draft",
    totalCents: invoice.total ?? 0,
    amountDueCents: invoice.amount_due ?? 0,
    hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
    pdfUrl: invoice.invoice_pdf ?? null,
    chartsAttached: attached.length,
    warning,
  };
}

export async function refreshInvoice(invoiceId: string): Promise<InvoiceRecord | null> {
  const inv = await stripe().invoices.retrieve(invoiceId);
  const row = await one<{ chart_count: number }>(
    "select chart_count from invoices where id = $1",
    [invoiceId],
  );
  await persistInvoice(inv, row?.chart_count ?? 0);
  return one<InvoiceRecord>("select * from invoices where id = $1", [invoiceId]);
}

export async function payInvoice(invoiceId: string): Promise<{ status: string }> {
  const inv = await stripe().invoices.pay(invoiceId);
  await persistInvoice(inv, 0);
  await logActivity("invoice_paid", `Invoice ${invoiceId} payment attempted · ${inv.status}`, invoiceId);
  return { status: inv.status ?? "unknown" };
}

/* ------------------------------------------------- customer balance */

export interface CustomerBalance {
  balanceCents: number;
  transactions: {
    id: string;
    amountCents: number;
    endingBalanceCents: number | null;
    type: string;
    description: string | null;
    created: number;
    creditNoteId: string | null;
  }[];
}

export async function customerBalance(): Promise<CustomerBalance | { error: string }> {
  const customerId = await getConfig("customer_id");
  if (!customerId) return { error: "Stripe Billing is not provisioned yet." };
  try {
    const customer = await stripe().customers.retrieve(customerId);
    if (customer.deleted) return { error: "Stripe customer was deleted." };
    const txns = await stripe().customers.listBalanceTransactions(customerId, {
      limit: 10,
    });
    return {
      balanceCents: customer.balance ?? 0,
      transactions: txns.data.map((t) => ({
        id: t.id,
        amountCents: t.amount,
        endingBalanceCents: t.ending_balance ?? null,
        type: t.type,
        description: t.description ?? null,
        created: t.created,
        creditNoteId:
          typeof t.credit_note === "string"
            ? t.credit_note
            : (t.credit_note?.id ?? null),
      })),
    };
  } catch (err) {
    return { error: describeStripeError(err) };
  }
}

/* ------------------------------------------------- usage from Stripe */

export interface MeterUsageRow {
  outcome: Outcome;
  label: string;
  meterId: string | null;
  usage: number | null;
  error?: string;
}

/** Reads aggregated usage back out of Stripe's meters, per outcome. */
export async function stripeMeterUsage(): Promise<MeterUsageRow[]> {
  const customerId = await getConfig("customer_id");
  const out: MeterUsageRow[] = [];
  // Stripe requires both bounds to sit on UTC day boundaries when the grouping
  // window is "day", so round the window outwards rather than using "now".
  const today = new Date();
  const startOfMonth = Math.floor(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1) / 1000,
  );
  const now = Math.floor(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 1) / 1000,
  );
  for (const spec of OUTCOME_LIST) {
    const meterId = await getConfig(spec.meterConfigKey);
    if (!meterId || !customerId) {
      out.push({ outcome: spec.key, label: spec.label, meterId, usage: null });
      continue;
    }
    try {
      const summaries = await stripe().billing.meters.listEventSummaries(meterId, {
        customer: customerId,
        start_time: startOfMonth,
        end_time: now,
        value_grouping_window: "day",
        limit: 100,
      });
      out.push({
        outcome: spec.key,
        label: spec.label,
        meterId,
        usage: summaries.data.reduce((a, s) => a + (s.aggregated_value ?? 0), 0),
      });
    } catch (err) {
      out.push({
        outcome: spec.key,
        label: spec.label,
        meterId,
        usage: null,
        error: describeStripeError(err),
      });
    }
  }
  return out;
}

export function priceLabel(outcome: Outcome) {
  const spec = outcomeSpec(outcome);
  return `${spec.label} · $${(spec.unitAmountCents / 100).toFixed(2)}/chart`;
}
