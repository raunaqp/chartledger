import { seedDemoWorkload } from "@/lib/seed";
import { ok, fail, body } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const { force } = await body<{ force: boolean }>(req);
    const result = await seedDemoWorkload(Boolean(force));
    const message = result.alreadySeeded
      ? `Ledger already holds ${result.historicalCharts.toLocaleString("en-US")} charts — nothing was reseeded.`
      : `Seeded ${result.historicalCharts.toLocaleString("en-US")} historical charts ($${(result.grossCents / 100).toLocaleString("en-US")} gross, $${(result.creditCents / 100).toFixed(2)} quality credits across ${result.failedAudits} failed audits) plus ${result.currentPeriodCharts} current-period charts awaiting Stripe usage submission.`;
    return ok({ result, message });
  } catch (err) {
    return fail(err, 500);
  }
}
