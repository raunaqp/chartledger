import { refreshInvoice } from "@/lib/billing";
import { ok, fail, body } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { invoiceId } = await body<{ invoiceId: string }>(req);
    if (!invoiceId) throw new Error("invoiceId is required.");
    const invoice = await refreshInvoice(invoiceId);
    return ok({
      invoice,
      message: invoice
        ? `${invoice.id} is ${invoice.status} · total $${((invoice.total_cents ?? 0) / 100).toFixed(2)} · amount due $${((invoice.amount_due_cents ?? 0) / 100).toFixed(2)}.`
        : "Invoice refreshed.",
    });
  } catch (err) {
    return fail(err, 400);
  }
}
