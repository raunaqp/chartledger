import type Stripe from "stripe";
import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { env } from "@/lib/env";
import { query, logActivity, ensureSchema } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stripe webhook receiver.
 *
 * - Verifies the Stripe signature against STRIPE_WEBHOOK_SECRET; an unsigned or
 *   mis-signed request is rejected with 400 and never processed.
 * - Idempotent: every event id is inserted into `stripe_events` first, and a
 *   replayed id short-circuits before any state change.
 */

async function claimEvent(event: Stripe.Event): Promise<boolean> {
  const rows = await query<{ id: string }>(
    `insert into stripe_events (id, type) values ($1, $2)
     on conflict (id) do nothing returning id`,
    [event.id, event.type],
  );
  return rows.length > 0;
}

async function markHandled(id: string, note: string) {
  await query("update stripe_events set handled = true, note = $2 where id = $1", [
    id,
    note,
  ]);
}

async function upsertInvoice(inv: Stripe.Invoice) {
  if (!inv.id) return;
  await query(
    `insert into invoices (id, status, total_cents, amount_due_cents, currency,
                           period_label, hosted_invoice_url, pdf_url, finalized_at, paid_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     on conflict (id) do update set
       status = excluded.status,
       total_cents = excluded.total_cents,
       amount_due_cents = excluded.amount_due_cents,
       hosted_invoice_url = coalesce(excluded.hosted_invoice_url, invoices.hosted_invoice_url),
       pdf_url = coalesce(excluded.pdf_url, invoices.pdf_url),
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
        : null,
      inv.hosted_invoice_url ?? null,
      inv.invoice_pdf ?? null,
      inv.status_transitions?.finalized_at
        ? new Date(inv.status_transitions.finalized_at * 1000).toISOString()
        : null,
      inv.status_transitions?.paid_at
        ? new Date(inv.status_transitions.paid_at * 1000).toISOString()
        : null,
    ],
  );
}

export async function POST(req: Request) {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "STRIPE_WEBHOOK_SECRET is not configured on this deployment." },
      { status: 500 },
    );
  }
  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ ok: false, error: "Missing stripe-signature header." }, { status: 400 });
  }

  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(raw, signature, secret);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: `Signature verification failed: ${err instanceof Error ? err.message : "unknown"}`,
      },
      { status: 400 },
    );
  }

  try {
    await ensureSchema();
    const fresh = await claimEvent(event);
    if (!fresh) {
      return NextResponse.json({ ok: true, duplicate: true, id: event.id });
    }

    switch (event.type) {
      case "invoice.finalized": {
        const inv = event.data.object as Stripe.Invoice;
        await upsertInvoice(inv);
        await logActivity("webhook", `invoice.finalized · ${inv.id} · $${((inv.total ?? 0) / 100).toFixed(2)}`, inv.id);
        await markHandled(event.id, "invoice recorded as finalized");
        break;
      }
      case "invoice.paid": {
        const inv = event.data.object as Stripe.Invoice;
        await upsertInvoice(inv);
        await logActivity("webhook", `invoice.paid · ${inv.id} · $${((inv.amount_paid ?? 0) / 100).toFixed(2)} received`, inv.id);
        await markHandled(event.id, "invoice marked paid");
        break;
      }
      case "invoice.payment_failed": {
        const inv = event.data.object as Stripe.Invoice;
        await upsertInvoice(inv);
        await logActivity("webhook", `invoice.payment_failed · ${inv.id} needs attention`, inv.id);
        await markHandled(event.id, "payment failure recorded");
        break;
      }
      case "credit_note.created": {
        const cn = event.data.object as Stripe.CreditNote;
        const chartId = cn.metadata?.chartledger_chart_id ?? null;
        if (chartId) {
          await query(
            `update charts set credit_note_id = $2 where id = $1 and credit_note_id is null`,
            [chartId, cn.id],
          );
          await query(
            `update audits set stripe_credit_note_id = $2, correction_status = 'credit_note_created'
             where chart_id = $1 and stripe_credit_note_id is null`,
            [chartId, cn.id],
          );
        }
        await logActivity(
          "webhook",
          `credit_note.created · ${cn.id} · $${((cn.amount ?? 0) / 100).toFixed(2)}${chartId ? ` for ${chartId}` : ""}`,
          cn.id,
        );
        await markHandled(event.id, "credit note reconciled to the chart ledger");
        break;
      }
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        // Grant once: the session id is the primary key, so a replayed event
        // (or a second event referencing the same session) inserts nothing.
        const granted = await query<{ session_id: string }>(
          `insert into prepaid_credits (session_id, amount_cents, currency, customer_id, event_id)
           values ($1,$2,$3,$4,$5)
           on conflict (session_id) do nothing
           returning session_id`,
          [
            session.id,
            session.amount_total ?? 0,
            session.currency ?? "usd",
            typeof session.customer === "string"
              ? session.customer
              : (session.customer?.id ?? null),
            event.id,
          ],
        );
        if (granted.length) {
          await logActivity(
            "prepaid",
            `Prepaid credit of $${((session.amount_total ?? 0) / 100).toFixed(2)} granted · checkout ${session.id}`,
            session.id,
          );
        }
        await markHandled(
          event.id,
          granted.length
            ? "prepaid credit granted"
            : "duplicate checkout session — no credit granted",
        );
        break;
      }
      default: {
        await markHandled(event.id, "received, no handler required");
      }
    }

    return NextResponse.json({ ok: true, id: event.id, type: event.type });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "handler failed" },
      { status: 500 },
    );
  }
}
