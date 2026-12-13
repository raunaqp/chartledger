"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button, ResultNote, type ActionResult } from "@/components/actions";
import { Badge } from "@/components/ui/primitives";

export interface Candidate {
  id: string;
  outcome: string;
  outcomeLabel: string;
  billableLabel: string;
  billingStatus: string;
  invoiceId: string | null;
  vendorId: string;
  specialty: string;
}

/**
 * Fails a chart in the buyer's quality audit and shows exactly what financial
 * correction Stripe applied — credit note id included.
 */
export function AuditForm({
  candidates,
  reasons,
}: {
  candidates: Candidate[];
  reasons: string[];
}) {
  const router = useRouter();
  const [chartId, setChartId] = useState(candidates[0]?.id ?? "");
  const [reason, setReason] = useState(reasons[0]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [, startTransition] = useTransition();

  const selected = candidates.find((c) => c.id === chartId);

  async function submit(path: "fail" | "pass") {
    if (!chartId) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(`/api/audits/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chartId, reason }),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok || data.ok !== true) {
        setResult({ ok: false, message: String(data.error ?? "Request failed") });
      } else {
        const r = data.result as { message: string };
        setResult({ ok: true, message: r.message });
        startTransition(() => router.refresh());
      }
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : "Network error",
      });
    } finally {
      setBusy(false);
    }
  }

  if (!candidates.length) {
    return (
      <p className="px-5 py-6 text-sm text-navy-400">
        No un-audited charts available. Process charts first.
      </p>
    );
  }

  return (
    <div className="space-y-4 px-5 py-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
            Chart under audit
          </span>
          <select
            value={chartId}
            onChange={(e) => setChartId(e.target.value)}
            className="mono w-full rounded-lg border border-navy-200 bg-white px-2.5 py-2 text-[12.5px] text-navy-800 focus:border-accent-500 focus:ring-2 focus:ring-accent-100 focus:outline-none"
          >
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} · {c.outcomeLabel} · {c.billableLabel} ·{" "}
                {c.invoiceId ? "invoiced" : c.billingStatus}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
            Audit failure reason
          </span>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-navy-200 bg-white px-2.5 py-2 text-[13px] text-navy-800 focus:border-accent-500 focus:ring-2 focus:ring-accent-100 focus:outline-none"
          >
            {reasons.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      </div>

      {selected ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-navy-50 px-3 py-2.5 text-xs text-navy-700">
          <Badge tone={selected.invoiceId ? "green" : "amber"}>
            {selected.invoiceId
              ? "Scenario 2 — already invoiced"
              : "Scenario 1 — not yet invoiced"}
          </Badge>
          <span>
            {selected.invoiceId
              ? `A real Stripe credit note will be created against invoice ${selected.invoiceId} and the credit applied to the customer balance.`
              : "The chart will be withdrawn from billable usage and its Stripe meter event cancelled. No credit note is created, because there is no invoice to credit."}
          </span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="danger" onClick={() => submit("fail")} disabled={busy}>
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <ShieldAlert className="size-3.5" />
          )}
          Fail audit &amp; apply correction
        </Button>
        <Button variant="secondary" onClick={() => submit("pass")} disabled={busy}>
          <ShieldCheck className="size-3.5" />
          Mark as passed
        </Button>
      </div>

      {result ? <ResultNote result={result} /> : null}
    </div>
  );
}
