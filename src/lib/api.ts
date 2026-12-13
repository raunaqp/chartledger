import { NextResponse } from "next/server";

export function ok<T extends object>(data: T, status = 200) {
  return NextResponse.json({ ok: true, ...data }, { status });
}

/**
 * Surfaces the real reason a request failed. ChartLedger never reports a
 * success it did not get from Stripe.
 */
export function fail(err: unknown, status = 400) {
  const message =
    err instanceof Error ? err.message : "Unexpected server error";
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function body<T>(req: Request): Promise<Partial<T>> {
  try {
    return (await req.json()) as Partial<T>;
  } catch {
    return {};
  }
}
