"use client";

import { Play, Layers, Database, RefreshCw } from "lucide-react";
import { ActionButton } from "@/components/actions";

/** The prominent demo scenario control used across the product. */
export function DemoBar({ seeded }: { seeded: boolean }) {
  return (
    <div className="rounded-xl border border-navy-800 bg-navy-900 p-5 text-white">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="max-w-xl">
          <p className="text-[11px] font-semibold tracking-wide text-accent-300 uppercase">
            Live demo scenario
          </p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">
            Process charts and bill Stripe for real
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-navy-200">
            Each processed chart writes an immutable ledger row and submits a real
            Stripe Billing meter event against the outcome&rsquo;s metered price.
            Nothing here is simulated — if Stripe rejects a call you will see the
            error, not a green tick.
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-3">
          {!seeded ? (
            <ActionButton
              endpoint="/api/demo/seed"
              label="Load demo workload"
              pendingLabel="Seeding 2,400 charts…"
              variant="primary"
              icon={<Database className="size-3.5" />}
            />
          ) : null}
          <ActionButton
            endpoint="/api/charts/process"
            payload={{ count: 1 }}
            label="Process 1 chart"
            pendingLabel="Processing…"
            icon={<Play className="size-3.5" />}
          />
          <ActionButton
            endpoint="/api/charts/process"
            payload={{ count: 10 }}
            label="Process 10 charts"
            pendingLabel="Processing 10…"
            variant="primary"
            icon={<Layers className="size-3.5" />}
          />
          <ActionButton
            endpoint="/api/billing/sync-usage"
            label="Sync usage"
            pendingLabel="Syncing…"
            variant="ghost"
            icon={<RefreshCw className="size-3.5" />}
            className="[&_button]:text-navy-200 [&_button]:hover:bg-navy-800"
          />
        </div>
      </div>
    </div>
  );
}
