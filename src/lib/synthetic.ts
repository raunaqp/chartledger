import type { Outcome } from "./types";
import { OUTCOMES } from "./pricing";

/** Deterministic PRNG so a reseed reproduces the same demonstration workload. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const SPECIALTIES = [
  "Internal Medicine",
  "Orthopedics",
  "Cardiology",
  "Emergency Medicine",
  "Radiology",
  "Gastroenterology",
  "OB/GYN",
  "Nephrology",
  "Pulmonology",
  "General Surgery",
];

export const PAYERS = [
  "Medicare Part B",
  "Medicaid (PA)",
  "UnitedHealthcare",
  "Aetna",
  "Cigna",
  "Blue Cross Blue Shield",
  "Humana",
  "Self-pay",
];

export const VENDORS = [
  { id: "VND-BLR-01", name: "Meridian Coding Services", city: "Bengaluru, IN", coders: 48 },
  { id: "VND-HYD-02", name: "Sentinel RCM Partners", city: "Hyderabad, IN", coders: 36 },
  { id: "VND-CHN-03", name: "Caduceus Health Ops", city: "Chennai, IN", coders: 22 },
];

export const AUDIT_REASONS = [
  "Unbundling — modifier 59 applied without supporting documentation",
  "E/M level unsupported by documented history and MDM",
  "Primary diagnosis sequencing incorrect for the encounter",
  "Laterality modifier missing on a bilateral procedure",
  "CPT selected does not match the documented procedure note",
  "Medical necessity not established for the billed service",
  "Discharge status code inconsistent with the disposition note",
];

export interface SyntheticChart {
  id: string;
  outcome: Outcome;
  billable_cents: number;
  specialty: string;
  payer: string;
  cpt_count: number;
  icd_count: number;
  vendor_id: string;
  coder_ref: string;
  processed_at: Date;
}

function pick<T>(r: () => number, arr: T[]): T {
  return arr[Math.floor(r() * arr.length) % arr.length];
}

/** Weighted outcome draw matching the production mix (75% / 17% / 8%). */
export function drawOutcome(r: () => number): Outcome {
  const x = r();
  if (x < 0.75) return "auto_coded";
  if (x < 0.92) return "human_review";
  return "missing_documentation";
}

export function buildChart(
  r: () => number,
  id: string,
  outcome: Outcome,
  processedAt: Date,
): SyntheticChart {
  const spec = OUTCOMES[outcome];
  const vendorBias = r();
  const vendor =
    vendorBias < 0.5 ? VENDORS[0] : vendorBias < 0.82 ? VENDORS[1] : VENDORS[2];
  return {
    id,
    outcome,
    billable_cents: spec.unitAmountCents,
    specialty: pick(r, SPECIALTIES),
    payer: pick(r, PAYERS),
    cpt_count: outcome === "missing_documentation" ? 0 : 1 + Math.floor(r() * 5),
    icd_count: outcome === "missing_documentation" ? 0 : 1 + Math.floor(r() * 4),
    vendor_id: vendor.id,
    coder_ref: `${vendor.id.split("-")[1]}-CPC-${String(1 + Math.floor(r() * vendor.coders)).padStart(3, "0")}`,
    processed_at: processedAt,
  };
}

export function periodOf(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function currentPeriod(): string {
  return periodOf(new Date());
}
