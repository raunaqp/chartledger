import type { Outcome } from "./types";

export interface OutcomeSpec {
  key: Outcome;
  label: string;
  shortLabel: string;
  unitAmountCents: number;
  /** Stripe meter event_name — must stay stable, meter events key off it. */
  eventName: string;
  meterConfigKey: string;
  priceConfigKey: string;
  description: string;
  /** Tailwind token used for charts and badges. */
  accent: string;
  tint: string;
}

export const OUTCOMES: Record<Outcome, OutcomeSpec> = {
  auto_coded: {
    key: "auto_coded",
    label: "Auto-coded",
    shortLabel: "Auto",
    unitAmountCents: 500,
    eventName: "chartledger_auto_coded_chart",
    meterConfigKey: "meter_auto_coded",
    priceConfigKey: "price_auto_coded",
    description:
      "Chart coded end-to-end by the vendor's primary coder with no escalation.",
    accent: "#1d4ed8",
    tint: "bg-blue-50 text-blue-700 ring-blue-200",
  },
  human_review: {
    key: "human_review",
    label: "Human review",
    shortLabel: "Review",
    unitAmountCents: 800,
    eventName: "chartledger_human_review_chart",
    meterConfigKey: "meter_human_review",
    priceConfigKey: "price_human_review",
    description:
      "Chart escalated to a senior certified coder (CPC) for review before release.",
    accent: "#7c3aed",
    tint: "bg-violet-50 text-violet-700 ring-violet-200",
  },
  missing_documentation: {
    key: "missing_documentation",
    label: "Missing documentation",
    shortLabel: "Missing docs",
    unitAmountCents: 100,
    eventName: "chartledger_missing_documentation_chart",
    meterConfigKey: "meter_missing_documentation",
    priceConfigKey: "price_missing_documentation",
    description:
      "Chart could not be coded — returned to the provider for documentation. Billed at the triage rate.",
    accent: "#0f766e",
    tint: "bg-teal-50 text-teal-700 ring-teal-200",
  },
};

export const OUTCOME_LIST: OutcomeSpec[] = [
  OUTCOMES.auto_coded,
  OUTCOMES.human_review,
  OUTCOMES.missing_documentation,
];

export function outcomeSpec(outcome: Outcome): OutcomeSpec {
  const spec = OUTCOMES[outcome];
  if (!spec) throw new Error(`Unknown coding outcome: ${outcome}`);
  return spec;
}

export const CUSTOMER_NAME = "Acme US Billing Services";
export const CUSTOMER_EMAIL = "ap@acmeusbilling.example.com";
export const PRODUCT_NAME = "ChartLedger — Outcome-based Medical Coding";
export const SUBSCRIPTION_NICKNAME = "ChartLedger Outcome Billing (monthly)";
