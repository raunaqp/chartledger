import { generateInvoice } from "@/lib/billing";
import { ok, fail } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST() {
  try {
    const invoice = await generateInvoice();
    const base = `Stripe invoice ${invoice.invoiceId} is ${invoice.status} · $${(invoice.totalCents / 100).toFixed(2)} total · ${invoice.chartsAttached} charts attributed.`;
    return ok({
      invoice,
      message: invoice.warning ? `${base} ${invoice.warning}` : base,
    });
  } catch (err) {
    return fail(err, 400);
  }
}
