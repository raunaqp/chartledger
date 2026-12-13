import type { ReactNode } from "react";
import { HelpCircle } from "lucide-react";

/**
 * Plain-language explainer for an unfamiliar billing term. CSS-only so it works
 * without JavaScript and on touch (focus opens it).
 */
export function Term({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <span className="group relative inline-flex items-center gap-1 align-baseline">
      <span className="font-semibold text-navy-900 underline decoration-navy-300 decoration-dotted underline-offset-2">
        {label}
      </span>
      <button
        type="button"
        aria-label={`What is ${label}?`}
        className="text-navy-400 transition-colors hover:text-accent-600 focus:text-accent-600 focus:outline-none"
      >
        <HelpCircle className="size-3.5" />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-0 z-40 mb-2 w-64 rounded-lg bg-navy-900 px-3 py-2 text-[12px] leading-relaxed font-normal text-navy-50 opacity-0 shadow-lg transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
      >
        {children}
      </span>
    </span>
  );
}
