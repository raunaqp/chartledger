import { passChart } from "@/lib/audits";
import { ok, fail, body } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { chartId, note } = await body<{ chartId: string; note: string }>(req);
    if (!chartId) throw new Error("chartId is required.");
    const result = await passChart(chartId, note);
    return ok({ result, message: result.message });
  } catch (err) {
    return fail(err, 400);
  }
}
