import Link from "next/link";
import { Card, CardHeader, Badge, Mono, SectionTitle } from "@/components/ui/primitives";
import { DemoVideo } from "@/components/demo-video";
import { ArrowRight, Compass, Code2 } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Product demo — ChartLedger",
  description:
    "A 2 minute 24 second walkthrough of outcome-based chart billing: AI-assisted clinical chart intelligence, human quality review and Stripe-powered billing.",
};

const CHAPTERS = [
  ["0:00", "The problem — coding billed by the hour"],
  ["0:21", "Chart intake and clinical extraction"],
  ["0:43", "Documentation gaps and evidence-linked codes"],
  ["1:04", "Human review and approval"],
  ["1:23", "Outcome-based billing and Stripe metering"],
  ["1:43", "Prepaid credit, quality credits, reconciliation"],
  ["2:04", "Vendor economics and close"],
];

export default function ProductDemoPage() {
  return (
    <div className="space-y-6">
      <SectionTitle sub="The complete product in one pass — clinical documentation through to financial reconciliation.">
        Product demo
      </SectionTitle>

      <DemoVideo />

      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="What the recording covers"
            subtitle="Chapter timings for the 2:24 walkthrough."
          />
          <ol className="divide-y divide-navy-100">
            {CHAPTERS.map(([t, label]) => (
              <li key={t} className="flex items-center gap-4 px-5 py-2.5">
                <Mono className="w-12 shrink-0 text-navy-500">{t}</Mono>
                <span className="text-[13px] text-navy-800">{label}</span>
              </li>
            ))}
          </ol>
        </Card>

        <Card className="p-5">
          <p className="text-[11px] font-semibold tracking-wide text-accent-700 uppercase">
            Prefer to click around?
          </p>
          <h2 className="mt-1.5 text-[15px] font-semibold tracking-tight text-navy-950">
            Take the guided walkthrough
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-navy-600">
            The video shows the complete product end to end. The guided
            walkthrough is interactive — eight steps through the same workflows,
            with the real Stripe objects behind them open to inspection.
          </p>
          <Link
            href="/demo"
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent-600 px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-accent-700"
          >
            <Compass className="size-4" />
            Open the guided demo
          </Link>
          <Link
            href="/overview"
            className="mt-2 inline-flex items-center gap-1 px-1 py-2 text-[13px] font-semibold text-navy-600 hover:text-navy-900"
          >
            Or go straight to the dashboard <ArrowRight className="size-3.5" />
          </Link>
          <a
            href="https://github.com/raunaqp/chartledger"
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1.5 px-1 py-2 text-[13px] font-semibold text-navy-500 hover:text-navy-900"
          >
            <Code2 className="size-3.5" /> View source
          </a>
        </Card>
      </section>

      <p className="text-xs leading-relaxed text-navy-400">
        Recorded against this application. AI Chart Intake appears in a{" "}
        <Badge tone="slate">controlled local environment</Badge> and is disabled
        in production; everything else is the live deployment. Synthetic chart
        data only — no PHI.
      </p>
    </div>
  );
}
