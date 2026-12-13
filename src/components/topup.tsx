"use client";

import { useState } from "react";
import { Loader2, CreditCard } from "lucide-react";
import { Button, ResultNote, type ActionResult } from "@/components/actions";

/**
 * Starts a ChartLedger-owned Stripe Checkout Session and sends the buyer to it.
 * No credit is granted here — only the webhook grants, after Stripe reports the
 * session paid.
 */
export function TopUpButtons({
  packs,
}: {
  packs: { amountCents: number; label: string }[];
}) {
  const [busy, setBusy] = useState<number | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);

  async function start(amountCents: number) {
    setBusy(amountCents);
    setResult(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amountCents }),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok || data.ok !== true || !data.url) {
        setResult({
          ok: false,
          message: String(data.error ?? `Could not start checkout (${res.status})`),
        });
        setBusy(null);
        return;
      }
      window.location.href = String(data.url);
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : "Network error",
      });
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {packs.map((p) => (
          <Button
            key={p.amountCents}
            variant="secondary"
            onClick={() => start(p.amountCents)}
            disabled={busy !== null}
          >
            {busy === p.amountCents ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CreditCard className="size-3.5" />
            )}
            Buy {p.label} credit
          </Button>
        ))}
        <span className="text-[12px] text-navy-400">
          Stripe Checkout, test mode · card 4242 4242 4242 4242
        </span>
      </div>
      {result ? <ResultNote result={result} /> : null}
    </div>
  );
}
