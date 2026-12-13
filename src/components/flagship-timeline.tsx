import { Card, Badge, Mono } from "@/components/ui/primitives";
import { dateTime } from "@/lib/format";
import { ExternalLink } from "lucide-react";
import type { Flagship } from "@/lib/flagship";

/**
 * One synthetic chart, followed from intake at the US provider through to the
 * Stripe credit note that corrected it. Each stage is tagged with whether it is
 * a synthetic record or a real Stripe test-mode object.
 */
export function FlagshipTimeline({ chart }: { chart: Flagship }) {
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-navy-950">
            One chart, end to end
          </h2>
          <p className="mt-1 text-sm text-navy-500">
            <Mono>{chart.chartId}</Mono> — from intake at the US provider to the
            Stripe credit note that corrected it.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="flex items-center gap-1.5 text-navy-500">
            <span className="size-2 rounded-full bg-emerald-500" /> Real Stripe object
          </span>
          <span className="flex items-center gap-1.5 text-navy-500">
            <span className="size-2 rounded-full bg-navy-300" /> Synthetic record
          </span>
        </div>
      </div>

      <Card className="overflow-hidden">
        <ol className="divide-y divide-navy-100">
          {chart.stages.map((s) => (
            <li key={s.n} className="relative flex gap-4 px-5 py-4">
              <div className="flex shrink-0 flex-col items-center">
                <span
                  className={`grid size-7 place-items-center rounded-full text-[11px] font-semibold ${
                    s.evidence === "stripe"
                      ? "bg-emerald-600 text-white"
                      : "bg-navy-100 text-navy-700"
                  }`}
                >
                  {s.n}
                </span>
                {s.n < chart.stages.length ? (
                  <span className="mt-1 w-px flex-1 bg-navy-200" />
                ) : null}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h3 className="text-[14px] font-semibold text-navy-900">
                    {s.title}
                  </h3>
                  {s.evidence === "stripe" ? (
                    <Badge tone="green">Stripe</Badge>
                  ) : (
                    <Badge tone="slate">Synthetic</Badge>
                  )}
                  {s.at ? (
                    <span className="text-[11px] text-navy-400 tnum">
                      {dateTime(s.at)}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-navy-600">
                  {s.summary}
                </p>
                <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                  {s.facts.map((f) => (
                    <div key={f.label} className="min-w-0">
                      <dt className="text-[10.5px] font-semibold tracking-wide text-navy-400 uppercase">
                        {f.label}
                      </dt>
                      <dd className="mt-0.5 truncate text-[12.5px] text-navy-800">
                        {f.mono ? <Mono>{f.value}</Mono> : f.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-navy-100 bg-navy-50/50 px-5 py-3.5">
          <p className="text-[12.5px] text-navy-600">
            Billed ${(chart.billableCents / 100).toFixed(2)}, credited back{" "}
            <span className="font-semibold text-rose-700">
              ${(chart.creditCents / 100).toFixed(2)}
            </span>{" "}
            — net cost for this chart is $0.00.
          </p>
          {chart.invoiceUrl ? (
            <a
              href={chart.invoiceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-accent-700 hover:text-accent-800"
            >
              Open the Stripe invoice <ExternalLink className="size-3.5" />
            </a>
          ) : null}
        </div>
      </Card>
    </section>
  );
}
