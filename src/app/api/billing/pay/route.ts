import { payInvoice } from "@/lib/billing";
import { ok, fail, body } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { invoiceId } = await body<{ invoiceId: string }>(req);
    if (!invoiceId) throw new Error("invoiceId is required.");
    const result = await payInvoice(invoiceId);
    return ok({
      result,
      message: `Payment attempted — Stripe reports invoice ${invoiceId} as ${result.status}.`,
    });
  } catch (err) {
    return fail(err, 400);
  }
}
