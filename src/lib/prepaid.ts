import { query, one, getConfig, logActivity } from "./db";
import { stripe, describeStripeError } from "./stripe";

/**
 * Prepaid credit packs.
 *
 * ChartLedger creates its own Stripe Checkout Session for each purchase, bound
 * to the ChartLedger customer and tagged with ChartLedger metadata. Credits are
 * granted only by the webhook, only after Stripe reports the session paid, and
 * only once per session id.
 *
 * A granted credit is applied to the Stripe customer balance, so prepaid
 * credit, usage-based billing and quality credits all reconcile in one place:
 * Stripe applies the balance to the next invoice automatically.
 */
export const CREDIT_PACKS = [
  { amountCents: 1000, label: "$10" },
  { amountCents: 5000, label: "$50" },
  { amountCents: 20000, label: "$200" },
] as const;

export const PREPAID_PURPOSE = "chartledger_prepaid_credit";

export interface PrepaidPurchase {
  session_id: string;
  amount_cents: number;
  balance_txn_id: string | null;
  grant_error: string | null;
  created_at: string;
}

export interface PrepaidState {
  balanceCents: number;
  purchases: PrepaidPurchase[];
  failedGrants: number;
}

export async function prepaidState(): Promise<PrepaidState> {
  const total = await one<{ total: string }>(
    "select coalesce(sum(amount_cents),0)::text as total from prepaid_credits where balance_txn_id is not null",
  );
  const purchases = await query<PrepaidPurchase>(
    `select session_id, amount_cents, balance_txn_id, grant_error, created_at
     from prepaid_credits order by created_at desc limit 8`,
  );
  return {
    balanceCents: Number(total?.total ?? 0),
    purchases,
    failedGrants: purchases.filter((p) => p.grant_error).length,
  };
}

/** Creates a Checkout Session owned by ChartLedger for one credit pack. */
export async function createCreditCheckout(
  amountCents: number,
  origin: string,
): Promise<{ url: string; sessionId: string }> {
  const pack = CREDIT_PACKS.find((p) => p.amountCents === amountCents);
  if (!pack) throw new Error(`Unknown credit pack amount: ${amountCents}`);

  const customerId = await getConfig("customer_id");
  if (!customerId) {
    throw new Error(
      "Stripe Billing is not provisioned yet, so a credit purchase cannot be attributed to a customer.",
    );
  }

  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    customer: customerId,
    client_reference_id: PREPAID_PURPOSE,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: pack.amountCents,
          product_data: {
            name: `ChartLedger prepaid credit — ${pack.label}`,
            description:
              "Prepaid balance applied against outcome-based chart billing.",
          },
        },
      },
    ],
    metadata: {
      chartledger: "true",
      purpose: PREPAID_PURPOSE,
      credit_cents: String(pack.amountCents),
    },
    success_url: `${origin}/billing?topup=success`,
    cancel_url: `${origin}/billing?topup=cancelled`,
  });

  if (!session.url) throw new Error("Stripe did not return a Checkout URL.");
  return { url: session.url, sessionId: session.id };
}

/**
 * Applies a paid checkout session as credit on the Stripe customer balance.
 * Safe to call repeatedly: the session id is the primary key, so a replayed
 * webhook inserts nothing and no second balance transaction is created.
 */
export async function grantPrepaidCredit(
  session: {
    id: string;
    amount_total: number | null;
    currency: string | null;
    customer: string | null;
    payment_status: string | null;
    metadata: Record<string, string> | null;
  },
  eventId: string,
): Promise<{ granted: boolean; reason: string }> {
  if (session.metadata?.purpose !== PREPAID_PURPOSE) {
    return {
      granted: false,
      reason: "not a ChartLedger prepaid checkout — ignored",
    };
  }
  if (session.payment_status !== "paid") {
    return {
      granted: false,
      reason: `payment_status is ${session.payment_status ?? "unknown"} — no credit granted`,
    };
  }

  const amount = session.amount_total ?? 0;
  if (amount <= 0) return { granted: false, reason: "zero amount — no credit granted" };

  const claimed = await query<{ session_id: string }>(
    `insert into prepaid_credits (session_id, amount_cents, currency, customer_id, event_id)
     values ($1,$2,$3,$4,$5)
     on conflict (session_id) do nothing
     returning session_id`,
    [session.id, amount, session.currency ?? "usd", session.customer, eventId],
  );
  if (!claimed.length) {
    return { granted: false, reason: "duplicate checkout session — no second credit" };
  }

  const customerId = session.customer ?? (await getConfig("customer_id"));
  if (!customerId) {
    await query("update prepaid_credits set grant_error = $2 where session_id = $1", [
      session.id,
      "No Stripe customer to credit.",
    ]);
    return { granted: false, reason: "no customer on the session — grant recorded as failed" };
  }

  try {
    // Negative amount = credit held by the customer, which Stripe applies to
    // the next invoice automatically.
    const txn = await stripe().customers.createBalanceTransaction(
      customerId,
      {
        amount: -amount,
        currency: session.currency ?? "usd",
        description: `ChartLedger prepaid credit · checkout ${session.id}`,
        metadata: {
          chartledger: "true",
          purpose: PREPAID_PURPOSE,
          checkout_session: session.id,
        },
      },
      { idempotencyKey: `prepaid:${session.id}` },
    );
    await query(
      "update prepaid_credits set balance_txn_id = $2, grant_error = null where session_id = $1",
      [session.id, txn.id],
    );
    await logActivity(
      "prepaid",
      `Prepaid credit of $${(amount / 100).toFixed(2)} applied to the customer balance · ${txn.id}`,
      session.id,
    );
    return { granted: true, reason: `credit applied to customer balance (${txn.id})` };
  } catch (err) {
    const message = describeStripeError(err);
    await query("update prepaid_credits set grant_error = $2 where session_id = $1", [
      session.id,
      message,
    ]);
    await logActivity(
      "prepaid_failed",
      `Prepaid credit for checkout ${session.id} could not be applied: ${message}`,
      session.id,
    );
    return { granted: false, reason: `balance credit failed: ${message}` };
  }
}
