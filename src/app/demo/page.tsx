import Link from "next/link";
import { envReport } from "@/lib/env";
import { demoSample, stripeEvidence } from "@/lib/demo";
import { flagshipChart } from "@/lib/flagship";
import { FlagshipTimeline } from "@/components/flagship-timeline";
import { OUTCOME_LIST } from "@/lib/pricing";
import { GuidedDemo } from "@/components/guided-demo";
import { Card, Badge, Mono } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Guided demo — ChartLedger",
  description:
    "A 3-minute walkthrough of outcome-based chart billing, Stripe Billing Meters, invoices and automatic quality credits.",
};

export default async function DemoPage() {
  const env = envReport();

  if (!env.databaseUrlPresent) {
    return (
      <Card className="p-6 text-sm text-navy-600">
        The guided demo reads the chart ledger, which needs <Mono>DATABASE_URL</Mono>{" "}
        configured on this deployment.
      </Card>
    );
  }

  const [charts, evidence, flagship] = await Promise.all([
    demoSample(),
    stripeEvidence(),
    flagshipChart(),
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-navy-950">
              Guided demo
            </h1>
            <Badge tone="amber">Stripe Test Mode</Badge>
            <Badge tone="slate">Read-only walkthrough</Badge>
          </div>
          <p className="mt-1 max-w-3xl text-sm text-navy-500">
            Seven steps, about three minutes. Real Stripe objects are marked
            green, synthetic records grey, and simulated actions amber. Nothing
            in this walkthrough changes Stripe.
          </p>
        </div>
        <Link
          href="/"
          className="text-[13px] font-semibold text-navy-500 hover:text-navy-800"
        >
          ← Back to start
        </Link>
      </div>

      <GuidedDemo
        charts={charts}
        evidence={evidence}
        flagshipId={flagship?.chartId ?? null}
        rates={OUTCOME_LIST.map((o) => ({
          label: o.label,
          unitAmountCents: o.unitAmountCents,
          description: o.description,
          eventName: o.eventName,
        }))}
      />

      {flagship ? <FlagshipTimeline chart={flagship} /> : null}
    </div>
  );
}
