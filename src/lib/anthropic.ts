import Anthropic from "@anthropic-ai/sdk";
import { anthropicConfigured, requireAnthropicKey } from "./env";

/**
 * Single server-side Anthropic client, mirroring how `stripe.ts` holds the
 * Stripe client. The API key is read from the environment inside this module
 * and never leaves the server.
 */
let client: Anthropic | null = null;

export function anthropic(): Anthropic {
  if (!client) {
    client = new Anthropic({
      apiKey: requireAnthropicKey(),
      maxRetries: 0, // retries are handled explicitly in extraction.ts so each
      // attempt can be recorded on the extraction row
      timeout: 10 * 60 * 1000,
    });
  }
  return client;
}

/** The model every extraction runs on. Recorded on each extraction row. */
export const EXTRACTION_MODEL = "claude-opus-5-5";

/** Effort level for extraction — coding evidence is correctness-sensitive. */
export const EXTRACTION_EFFORT = "high" as const;

export const EXTRACTION_MAX_TOKENS = 32_000;

export interface AnthropicReport {
  keyPresent: boolean;
  model: string;
  effort: string;
}

export function anthropicReport(): AnthropicReport {
  return {
    keyPresent: anthropicConfigured(),
    model: EXTRACTION_MODEL,
    effort: EXTRACTION_EFFORT,
  };
}

/** True for failures that are worth retrying: rate limits, 5xx, connections. */
export function isRetryableAnthropicError(err: unknown): boolean {
  if (err instanceof Anthropic.RateLimitError) return true;
  if (err instanceof Anthropic.APIConnectionError) return true;
  if (err instanceof Anthropic.APIError) {
    const status = err.status ?? 0;
    return status === 408 || status === 409 || status >= 500;
  }
  return false;
}

/** Normalises an Anthropic error into something safe and useful for the UI. */
export function describeAnthropicError(err: unknown): string {
  if (err instanceof Anthropic.APIError) {
    const parts = [
      err.status ? `HTTP ${err.status}` : null,
      err.name,
      err.message,
    ].filter(Boolean);
    return parts.join(" · ");
  }
  if (err instanceof Error) return err.message;
  return "Unknown error talking to the Anthropic API";
}
