import Link from "next/link";
import { envReport } from "@/lib/env";
import { storedStripeConfig } from "@/lib/stripe-setup";
import { TriangleAlert } from "lucide-react";

/** Honest, actionable status strip. Never claims Stripe is wired when it isn't. */
export async function SetupBanner() {
  const env = envReport();
  let configured = false;
  let dbError: string | null = null;

  if (env.databaseUrlPresent) {
    try {
      const cfg = await storedStripeConfig();
      configured = Boolean(cfg.customerId && cfg.subscriptionId);
    } catch (err) {
      dbError = err instanceof Error ? err.message : "Database unreachable";
    }
  }

  const problems: { text: string; cta?: string }[] = [];
  if (!env.databaseUrlPresent)
    problems.push({ text: "DATABASE_URL is not set — the chart ledger has nowhere to persist." });
  if (dbError) problems.push({ text: `Database error: ${dbError}` });
  if (!env.stripeKeyPresent)
    problems.push({ text: "STRIPE_SECRET_KEY is not set — no Stripe calls can be made." });
  if (env.stripeKeyMode === "live")
    problems.push({ text: "A LIVE Stripe key is configured. ChartLedger is a demonstration app — use a test key." });
  if (env.stripeKeyPresent && env.databaseUrlPresent && !dbError && !configured)
    problems.push({
      text: "Stripe Billing is not provisioned yet.",
      cta: "Open Stripe Integration",
    });

  if (!problems.length) return null;

  return (
    <div className="border-b border-amber-200 bg-amber-50">
      <div className="mx-auto flex max-w-[1400px] items-start gap-2.5 px-5 py-2.5">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-amber-900">
          {problems.map((p, i) => (
            <span key={i}>
              {p.text}
              {p.cta ? (
                <Link href="/settings" className="ml-1 font-semibold underline underline-offset-2">
                  {p.cta}
                </Link>
              ) : null}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
