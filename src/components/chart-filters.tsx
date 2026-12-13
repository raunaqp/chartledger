"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Search, X } from "lucide-react";
import { OUTCOME_LIST } from "@/lib/pricing";
import { periodLabel } from "@/lib/format";
import { Button } from "@/components/actions";

const SELECT =
  "rounded-lg border border-navy-200 bg-white px-2.5 py-1.5 text-[13px] text-navy-800 focus:border-accent-500 focus:ring-2 focus:ring-accent-100 focus:outline-none";

export function ChartFilters({ periods }: { periods: string[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");

  function update(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (!value || value === "all") next.delete(key);
    else next.set(key, value);
    next.delete("id");
    router.push(`/charts?${next.toString()}`);
  }

  return (
    <div className="flex flex-wrap items-center gap-2 px-5 py-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          update("q", q);
        }}
        className="relative"
      >
        <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-navy-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search chart ID, coder, specialty"
          className="w-64 rounded-lg border border-navy-200 bg-white py-1.5 pr-8 pl-8 text-[13px] text-navy-800 placeholder:text-navy-400 focus:border-accent-500 focus:ring-2 focus:ring-accent-100 focus:outline-none"
        />
        {q ? (
          <button
            type="button"
            onClick={() => {
              setQ("");
              update("q", "");
            }}
            className="absolute top-2 right-2 text-navy-400 hover:text-navy-700"
            aria-label="Clear search"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </form>

      <select
        className={SELECT}
        value={params.get("outcome") ?? "all"}
        onChange={(e) => update("outcome", e.target.value)}
        aria-label="Filter by outcome"
      >
        <option value="all">All outcomes</option>
        {OUTCOME_LIST.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </select>

      <select
        className={SELECT}
        value={params.get("audit") ?? "all"}
        onChange={(e) => update("audit", e.target.value)}
        aria-label="Filter by audit status"
      >
        <option value="all">All audit states</option>
        <option value="not_audited">Not audited</option>
        <option value="passed">Audit passed</option>
        <option value="failed">Audit failed</option>
      </select>

      <select
        className={SELECT}
        value={params.get("billing") ?? "all"}
        onChange={(e) => update("billing", e.target.value)}
        aria-label="Filter by billing status"
      >
        <option value="all">All billing states</option>
        <option value="pending">Usage not sent</option>
        <option value="metered">Metered in Stripe</option>
        <option value="invoiced">Invoiced</option>
        <option value="excluded">Withheld from billing</option>
      </select>

      {periods.length > 1 ? (
        <select
          className={SELECT}
          value={params.get("period") ?? "all"}
          onChange={(e) => update("period", e.target.value)}
          aria-label="Filter by period"
        >
          <option value="all">All periods</option>
          {periods.map((p) => (
            <option key={p} value={p}>
              {periodLabel(p)}
            </option>
          ))}
        </select>
      ) : null}

      {params.toString() ? (
        <Button variant="ghost" onClick={() => router.push("/charts")}>
          Reset
        </Button>
      ) : null}
    </div>
  );
}
