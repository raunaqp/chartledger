import Stripe from "stripe";
import { requireStripeKey } from "./env";

/**
 * Single server-side Stripe client. The API version is the one the installed
 * SDK (stripe@23.x) pins, so request/response shapes match the typings.
 */
let client: Stripe | null = null;

export function stripe(): Stripe {
  if (!client) {
    client = new Stripe(requireStripeKey(), {
      appInfo: { name: "ChartLedger", version: "1.0.0" },
    });
  }
  return client;
}

export const STRIPE_API_VERSION = Stripe.API_VERSION;

export function dashboardUrl(path: string): string {
  return `https://dashboard.stripe.com/test/${path.replace(/^\//, "")}`;
}

/** Normalises a Stripe error into something safe and useful for the UI. */
export function describeStripeError(err: unknown): string {
  if (err instanceof Stripe.errors.StripeError) {
    const parts = [err.type, err.code, err.message].filter(Boolean);
    return parts.join(" · ");
  }
  if (err instanceof Error) return err.message;
  return "Unknown error talking to Stripe";
}
