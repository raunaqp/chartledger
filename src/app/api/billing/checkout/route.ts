import { createCreditCheckout } from "@/lib/prepaid";
import { ok, fail, body } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { amountCents } = await body<{ amountCents: number }>(req);
    if (!amountCents) throw new Error("amountCents is required.");
    const origin = new URL(req.url).origin;
    const { url, sessionId } = await createCreditCheckout(Number(amountCents), origin);
    return ok({ url, sessionId, message: `Checkout session ${sessionId} created.` });
  } catch (err) {
    return fail(err, 400);
  }
}
