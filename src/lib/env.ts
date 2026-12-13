/**
 * Environment validation. Stripe secrets are read on the server only — nothing
 * in here is ever imported from a client component.
 */
import { z } from "zod";

const schema = z.object({
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  DATABASE_URL: z.string().min(1).optional(),
  APP_URL: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
});

const parsed = schema.safeParse({
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
  DATABASE_URL: process.env.DATABASE_URL,
  APP_URL: process.env.APP_URL,
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
});

export const env = parsed.success ? parsed.data : ({} as z.infer<typeof schema>);

export type EnvReport = {
  stripeKeyPresent: boolean;
  stripeKeyMode: "test" | "live" | "unknown" | "missing";
  webhookSecretPresent: boolean;
  databaseUrlPresent: boolean;
};

export function envReport(): EnvReport {
  const key = env.STRIPE_SECRET_KEY;
  return {
    stripeKeyPresent: Boolean(key),
    stripeKeyMode: !key
      ? "missing"
      : key.startsWith("sk_test_") || key.startsWith("rk_test_")
        ? "test"
        : key.startsWith("sk_live_") || key.startsWith("rk_live_")
          ? "live"
          : "unknown",
    webhookSecretPresent: Boolean(env.STRIPE_WEBHOOK_SECRET),
    databaseUrlPresent: Boolean(env.DATABASE_URL),
  };
}

/** Throws a message meant to be surfaced to the operator, not swallowed. */
export function requireStripeKey(): string {
  const key = env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error(
      "STRIPE_SECRET_KEY is not set. Add your Stripe test secret key to .env.local (local) or the Vercel project environment (deployed), then retry.",
    );
  }
  return key;
}

/**
 * The Anthropic key is read on the server only. It is never serialised into a
 * page, a response body or a client component — `anthropicConfigured()` is the
 * only thing the browser is ever told about it.
 */
export function anthropicConfigured(): boolean {
  return Boolean(env.ANTHROPIC_API_KEY);
}

export function requireAnthropicKey(): string {
  const key = env.ANTHROPIC_API_KEY;
  if (!key) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set, so ChartLedger cannot run AI extraction. Add an Anthropic API key to .env.local (local) or the Vercel project environment (deployed), then retry. Extraction is refused rather than faked.",
    );
  }
  return key;
}

export function requireDatabaseUrl(): string {
  const url = env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. ChartLedger needs a Postgres connection string for the chart ledger.",
    );
  }
  return url;
}
