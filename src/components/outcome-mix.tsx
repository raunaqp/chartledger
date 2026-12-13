import { OUTCOMES } from "@/lib/pricing";
import { num, usd, pct } from "@/lib/format";
import type { OutcomeBucket } from "@/lib/ledger";

/** Proportional outcome distribution — derived from the ledger, not hardcoded. */
export function OutcomeMix({
  buckets,
  total,
}: {
  buckets: OutcomeBucket[];
  total: number;
}) {
  return (
    <div className="px-5 py-4">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-navy-100">
        {buckets.map((b) => {
          const share = total ? b.count / total : 0;
          if (!share) return null;
          return (
            <span
              key={b.outcome}
              style={{
                width: `${share * 100}%`,
                backgroundColor: OUTCOMES[b.outcome].accent,
              }}
              title={`${b.label}: ${num(b.count)} charts`}
            />
          );
        })}
      </div>
      <dl className="mt-4 space-y-3">
        {buckets.map((b) => (
          <div key={b.outcome} className="flex items-center gap-3">
            <span
              className="size-2.5 shrink-0 rounded-sm"
              style={{ backgroundColor: OUTCOMES[b.outcome].accent }}
            />
            <dt className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium text-navy-800">
                {b.label}
              </span>
              <span className="block text-[11px] text-navy-500">
                ${(b.unitAmountCents / 100).toFixed(2)} per chart
              </span>
            </dt>
            <dd className="text-right">
              <span className="block text-[13px] font-semibold text-navy-900 tnum">
                {num(b.count)}
              </span>
              <span className="block text-[11px] text-navy-500 tnum">
                {total ? pct(b.count / total, 1) : "0%"} · {usd(b.grossCents)}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
