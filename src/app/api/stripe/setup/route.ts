import { ensureStripeSetup } from "@/lib/stripe-setup";
import { ensureVendors } from "@/lib/ledger";
import { ok, fail } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST() {
  try {
    await ensureVendors();
    const result = await ensureStripeSetup();
    const made = result.created.length
      ? `Created ${result.created.join(", ")}. `
      : "";
    const kept = result.reused.length
      ? `Reused ${result.reused.join(", ")}.`
      : "";
    return ok({
      result,
      message: `${made}${kept}`.trim() || "Stripe Billing verified.",
    });
  } catch (err) {
    return fail(err, 500);
  }
}
