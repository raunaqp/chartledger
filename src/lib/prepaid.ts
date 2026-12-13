import { query, one } from "./db";

/**
 * Prepaid credit packs bought through Stripe Checkout payment links.
 *
 * Credits are granted only by the webhook, only after Stripe reports the
 * checkout session complete, and only once per session id.
 */
export const CREDIT_PACKS = [
  { amountCents: 1000, label: "$10", url: "https://buy.stripe.com/test_3cIfZjdJB1XG65Geg52Fa00" },
  { amountCents: 5000, label: "$50", url: "https://buy.stripe.com/test_6oUaEZ8ph1XG9hS5Jz2Fa01" },
  { amountCents: 20000, label: "$200", url: "https://buy.stripe.com/test_dRm28tcFx59Scu48VL2Fa02" },
];

export interface PrepaidState {
  balanceCents: number;
  purchases: {
    session_id: string;
    amount_cents: number;
    created_at: string;
  }[];
}

export async function prepaidState(): Promise<PrepaidState> {
  const total = await one<{ total: string }>(
    "select coalesce(sum(amount_cents),0)::text as total from prepaid_credits",
  );
  const purchases = await query<{
    session_id: string;
    amount_cents: number;
    created_at: string;
  }>(
    "select session_id, amount_cents, created_at from prepaid_credits order by created_at desc limit 5",
  );
  return { balanceCents: Number(total?.total ?? 0), purchases };
}
