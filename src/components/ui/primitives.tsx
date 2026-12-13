import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-navy-200/70 bg-white shadow-[0_1px_2px_rgba(16,34,61,0.04),0_8px_24px_-16px_rgba(16,34,61,0.18)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 border-b border-navy-100 px-5 py-4",
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="text-sm font-semibold tracking-tight text-navy-900">{title}</h2>
        {subtitle ? (
          <p className="mt-0.5 text-xs leading-relaxed text-navy-500">{subtitle}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

type Tone =
  | "neutral"
  | "blue"
  | "green"
  | "amber"
  | "red"
  | "violet"
  | "teal"
  | "slate";

const TONES: Record<Tone, string> = {
  neutral: "bg-navy-50 text-navy-700 ring-navy-200",
  slate: "bg-slate-50 text-slate-600 ring-slate-200",
  blue: "bg-accent-50 text-accent-700 ring-accent-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  red: "bg-rose-50 text-rose-700 ring-rose-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
  teal: "bg-teal-50 text-teal-700 ring-teal-200",
};

export function Badge({
  tone = "neutral",
  children,
  className,
  mono,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
  mono?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset whitespace-nowrap",
        TONES[tone],
        mono && "mono text-[10.5px]",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Dot({ tone = "neutral" }: { tone?: Tone }) {
  const color: Record<Tone, string> = {
    neutral: "bg-navy-400",
    slate: "bg-slate-400",
    blue: "bg-accent-500",
    green: "bg-emerald-500",
    amber: "bg-amber-500",
    red: "bg-rose-500",
    violet: "bg-violet-500",
    teal: "bg-teal-500",
  };
  return <span className={cn("size-1.5 rounded-full", color[tone])} />;
}

export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  );
}

export function Th({
  children,
  className,
  right,
}: {
  children?: ReactNode;
  className?: string;
  right?: boolean;
}) {
  return (
    <th
      className={cn(
        "sticky top-0 border-b border-navy-100 bg-navy-50/60 px-4 py-2.5 text-left text-[11px] font-semibold tracking-wide text-navy-500 uppercase",
        right && "text-right",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  className,
  right,
}: {
  children?: ReactNode;
  className?: string;
  right?: boolean;
}) {
  return (
    <td
      className={cn(
        "border-b border-navy-100/70 px-4 py-2.5 align-middle text-navy-800",
        right && "text-right tnum",
        className,
      )}
    >
      {children}
    </td>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="px-5 py-10 text-center text-sm text-navy-400">{children}</div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  tone = "neutral",
  hint,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
  hint?: string;
}) {
  const bar: Record<Tone, string> = {
    neutral: "bg-navy-300",
    slate: "bg-slate-300",
    blue: "bg-accent-500",
    green: "bg-emerald-500",
    amber: "bg-amber-500",
    red: "bg-rose-500",
    violet: "bg-violet-500",
    teal: "bg-teal-500",
  };
  return (
    <Card className="relative overflow-hidden p-5">
      <span className={cn("absolute inset-x-0 top-0 h-0.5", bar[tone])} />
      <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
        {label}
      </p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-navy-950 tnum">
        {value}
      </p>
      {sub ? <p className="mt-1 text-xs text-navy-500">{sub}</p> : null}
      {hint ? <p className="mt-2 text-[11px] text-navy-400">{hint}</p> : null}
    </Card>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("mono text-[12px] text-navy-600", className)}>{children}</span>;
}

export function SectionTitle({
  children,
  sub,
}: {
  children: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <div className="mb-4">
      <h1 className="text-xl font-semibold tracking-tight text-navy-950">{children}</h1>
      {sub ? <p className="mt-1 text-sm text-navy-500">{sub}</p> : null}
    </div>
  );
}
