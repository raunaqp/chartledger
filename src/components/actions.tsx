"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Check, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-accent-600 text-white hover:bg-accent-700 focus-visible:outline-accent-600 disabled:bg-accent-300",
  secondary:
    "bg-white text-navy-700 ring-1 ring-navy-200 ring-inset hover:bg-navy-50 disabled:text-navy-300",
  ghost: "text-navy-600 hover:bg-navy-50 disabled:text-navy-300",
  danger:
    "bg-rose-600 text-white hover:bg-rose-700 focus-visible:outline-rose-600 disabled:bg-rose-300",
};

export function Button({
  children,
  variant = "secondary",
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...rest}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed",
        VARIANTS[variant],
        className,
      )}
    >
      {children}
    </button>
  );
}

export interface ActionResult {
  ok: boolean;
  message: string;
  detail?: ReactNode;
}

/**
 * Posts to a ChartLedger API route and reports exactly what came back.
 * A failure is shown as a failure — never as a success.
 */
export function ActionButton({
  endpoint,
  payload,
  label,
  pendingLabel,
  variant = "secondary",
  icon,
  className,
  confirm,
  onDone,
}: {
  endpoint: string;
  payload?: Record<string, unknown>;
  label: string;
  pendingLabel?: string;
  variant?: Variant;
  icon?: ReactNode;
  className?: string;
  confirm?: string;
  onDone?: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [, startTransition] = useTransition();

  async function run() {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload ?? {}),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok || data.ok !== true) {
        setResult({
          ok: false,
          message: String(data.error ?? `Request failed (${res.status})`),
        });
      } else {
        setResult({
          ok: true,
          message: String(data.message ?? "Done."),
        });
        startTransition(() => router.refresh());
        onDone?.();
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

  return (
    <div className={cn("flex flex-col items-start gap-2", className)}>
      <Button variant={variant} onClick={run} disabled={busy}>
        {busy ? <Loader2 className="size-3.5 animate-spin" /> : icon}
        {busy ? (pendingLabel ?? "Working…") : label}
      </Button>
      {result ? <ResultNote result={result} /> : null}
    </div>
  );
}

export function ResultNote({ result }: { result: ActionResult }) {
  return (
    <div
      className={cn(
        "cl-fade flex w-full items-start gap-2 rounded-lg px-3 py-2 text-xs leading-relaxed ring-1 ring-inset",
        result.ok
          ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
          : "bg-rose-50 text-rose-800 ring-rose-200",
      )}
    >
      {result.ok ? (
        <Check className="mt-px size-3.5 shrink-0" />
      ) : (
        <TriangleAlert className="mt-px size-3.5 shrink-0" />
      )}
      <span>{result.message}</span>
    </div>
  );
}
