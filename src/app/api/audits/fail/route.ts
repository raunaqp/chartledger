import { failChart } from "@/lib/audits";
import { ok, fail, body } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { chartId, reason } = await body<{ chartId: string; reason: string }>(req);
    if (!chartId) throw new Error("chartId is required.");
    const result = await failChart(chartId, reason ?? "");
    return ok({ result, message: result.message });
  } catch (err) {
    return fail(err, 400);
  }
}
