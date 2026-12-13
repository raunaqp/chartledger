# ChartLedger

**Every chart has a price. Every quality failure has a credit.**

Outcome-based billing and quality reconciliation for cross-border healthcare
operations, built on Stripe Billing.

### ▶ [Watch the 107-second product demo](https://github.com/raunaqp/chartledger/blob/main/demo/ChartLedger_Demo.mp4)

Narrated walkthrough, 1080p — recorded against the live deployment.
Narration and cue timings: [`demo/voiceover.md`](./demo/voiceover.md)

| | |
| --- | --- |
| **Live app** | https://chartledger.vercel.app |
| **Guided walkthrough** | https://chartledger.vercel.app/demo |
| **Recorded demo** | [`demo/ChartLedger_Demo.mp4`](./demo/ChartLedger_Demo.mp4) |

> ⚠️ **This is a Stripe test-mode hackathon demonstration, not a production
> healthcare billing deployment.** All chart records, patient references,
> vendors and coder identifiers are synthetic. No protected health information
> (PHI) exists anywhere in this application. It is not HIPAA-compliant, has no
> authentication, and must not be used with real patient or payment data.

---

## 1. The problem

US healthcare billing companies, revenue cycle management (RCM) firms and
clinic groups outsource medical coding to service providers in India. Those
contracts are priced **per hour** or **per seat**.

So the invoice says *1,600 hours at $9.25*. It does not say:

- how many charts were actually coded,
- what each chart cost,
- which charts needed a senior certified coder,
- which charts failed the buyer's quality audit,
- how much rework the buyer paid for twice,
- or which vendor delivered better value.

The buyer is purchasing an outcome — a correctly coded chart — but is billed
for an input. Quality failures cost the buyer money twice and cost the vendor
nothing.

## 2. The solution

ChartLedger turns outsourced medical coding into **chart-level, outcome-based
billing**. Every chart processed becomes a priced financial event metered in
Stripe. When the buyer fails a chart in their quality audit, the matching
financial correction is applied in Stripe automatically — and never twice.

| Coding outcome | Rate | Meaning |
| --- | --- | --- |
| Auto-coded | **$5.00** / chart | Coded end-to-end by the vendor's primary coder, no escalation |
| Human review | **$8.00** / chart | Escalated to a senior certified coder (CPC) before release |
| Missing documentation | **$1.00** / chart | Could not be coded — returned to the provider, billed at the triage rate |

## 3. Target customer and business model

**Buyer:** a US-based healthcare billing company, RCM provider or mid-sized
clinic group processing thousands of outsourced charts a month. Modelled here
as *Acme US Billing Services*, Philadelphia PA, billed in **USD** by card.

**Delivery:** India-based vendor partners in Bengaluru, Hyderabad and Chennai.

**Cross-border economics:** the US buyer is invoiced in USD on a Stripe
subscription; delivery happens offshore. ChartLedger prices the *outcome* the
buyer receives rather than the *hours* the vendor spends, and makes the
quality-adjusted cost of each offshore vendor directly comparable.

**Revenue model:** usage-based. One monthly subscription carrying three metered
prices; the buyer pays per chart delivered, net of quality credits.

## 4. Architecture and data flow

```
 Chart processed
   └─> charts row written        (Postgres — ledger first, Stripe second)
        └─> Stripe meter event   (identifier = chart id → retries cannot double-bill)
             └─> Stripe aggregates usage against the metered price
                  └─> close period → finalized Stripe invoice
                       └─> charts linked to invoice id

 Quality audit failure
   ├─ chart NOT invoiced  ─> Stripe meter event adjustment (usage cancelled)
   │                         chart → billing_status 'excluded', meter 'cancelled'
   └─ chart ALREADY invoiced ─> Stripe credit note against the finalized invoice
                               → customer balance → offsets next invoice

 Stripe webhooks ─> signature verified ─> event id claimed ─> ledger reconciled
```

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · Stripe Node
SDK 23 (API `2026-11-18.endive`) · Postgres (Neon) · Vercel.

Stripe secrets are server-side only; no Stripe key ever reaches the browser.
There is no authentication — this is a demonstration build.

**Key modules**

| Path | Responsibility |
| --- | --- |
| `src/lib/stripe-setup.ts` | Idempotent provisioning of customer, product, meters, prices, subscription |
| `src/lib/ledger.ts` | Chart processing, meter event submission, metrics, vendor scorecard |
| `src/lib/billing.ts` | Local preview, Stripe-computed preview, invoice generation, balance |
| `src/lib/audits.ts` | Quality audit, meter event cancellation, credit notes, duplicate guards |
| `src/lib/seed.ts` | The seeded demonstration workload (clearly labelled, never sent to Stripe) |
| `src/lib/demo.ts` | Read-only data for the guided demo — cannot mutate Stripe |
| `src/app/api/webhooks/stripe/route.ts` | Signature-verified, idempotent webhook handler |

**Database schema**

| Table | Purpose |
| --- | --- |
| `charts` | The chart ledger: outcome, price, billing status, audit status, meter event identifier, invoice id, credit note id |
| `audits` | Every quality audit with its unique `credit_key` and correction status |
| `invoices` | Stripe invoice objects mirrored locally for reconciliation |
| `stripe_events` | Webhook event ids — the replay guard (primary key) |
| `vendors` | India-based delivery partners |
| `config` | Provisioned Stripe object ids |
| `activity` | Ledger and reconciliation event log |

## 5. Exactly how Stripe is used

**Billing Meters** — three meters, one per coding outcome
(`chartledger_auto_coded_chart`, `chartledger_human_review_chart`,
`chartledger_missing_documentation_chart`). Aggregation `count`, customer
mapping `by_id` on `stripe_customer_id`.

**Meter events** — one per completed chart, created with
`billing.meterEvents.create`. The `identifier` is derived from the chart id
(`cl_chart_002431`), so Stripe rejects a repeat of the same chart as a duplicate
rather than billing it twice.

**Meter event adjustments** — `billing.meterEventAdjustments.create` with
`type: "cancel"` withdraws usage for a chart that fails audit *before* it is
invoiced, so the usage never reaches an invoice.

**Metered recurring prices** — three prices at $5.00 / $8.00 / $1.00,
`recurring.usage_type = "metered"`, each attached to its meter.

**Subscription** — one active monthly subscription carrying all three metered
price items for the buyer, with a test card as default payment method.

**Invoice preview** — `invoices.createPreview` returns Stripe's own computed
upcoming invoice. The UI keeps this visually distinct from ChartLedger's local
ledger calculation and from a real finalized invoice.

**Invoices** — generation updates the subscription's `billing_cycle_anchor` to
`{ type: "now" }`, which closes the usage period and makes Stripe issue an
invoice for the aggregated meter events; ChartLedger then finalizes it. Stripe
aggregates asynchronously (20–60 s), so **invoicing is refused while Stripe's
own computed total is still $0**, and charts are never attributed to a $0
invoice.

**Checkout (prepaid credit)** — `checkout.sessions.create` in `payment` mode,
bound to the ChartLedger customer and tagged
`purpose=chartledger_prepaid_credit`. The webhook ignores any session without
that tag and refuses to grant unless `payment_status` is `paid`. A granted
credit becomes a **customer balance transaction**, so prepaid credit, usage
billing and quality credits all reconcile on one balance.

**Credit notes** — `creditNotes.create` against the finalized invoice, with
`amount` always set, plus `credit_amount` when the invoice is already paid so
the credit lands on the customer balance and offsets the next invoice.

**Customer balance transactions** — read back via
`customers.listBalanceTransactions` and shown on the Billing page as the
next-invoice reconciliation.

**Webhooks** — `/api/webhooks/stripe` verifies the Stripe signature on every
request (unsigned requests are rejected with HTTP 400) and claims each event id
in `stripe_events` before processing, so a Stripe retry cannot apply the same
change twice. Handled: `invoice.finalized`, `invoice.paid`,
`invoice.payment_failed`, `credit_note.created`, `checkout.session.completed`.

### Duplicate-credit prevention (three layers)

1. **Pre-flight check** — a chart with an existing correction returns the
   original credit note instead of issuing a second one.
2. **Unique `credit_key`** — one audit per chart can only ever produce one
   credit row (`audit:CHART-002440:v1`, database unique constraint).
3. **Stripe idempotency key** — scoped to invoice, amount and allocation, so an
   identical replayed request returns the original credit note.

## 6. Setup

```bash
npm install
cp .env.example .env.local      # fill in the values below
npm run dev
```

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string for the chart ledger |
| `STRIPE_SECRET_KEY` | Stripe **test mode** secret key (`sk_test_…`) |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for `/api/webhooks/stripe` |

Then:

1. Open **Stripe Integration** → **Provision Stripe Billing** (idempotent).
2. Open **Overview** → **Load demo workload**.
3. Webhooks — local: `stripe listen --forward-to localhost:3000/api/webhooks/stripe`.
   Hosted: add an endpoint at `https://<domain>/api/webhooks/stripe`.

### Deployment (Vercel)

```bash
vercel link
vercel integration add neon --non-interactive --no-claim   # or any hosted Postgres
vercel env add STRIPE_SECRET_KEY production
vercel env add STRIPE_WEBHOOK_SECRET production
vercel deploy --prod
```

## 7. Verified demo scenario

Confirmed end to end against live Stripe test mode on 13 Dec 2026, on the
deployed application:

| Step | Result |
| --- | --- |
| Provisioning | customer, product, 3 meters, 3 metered prices, 1 subscription created |
| Meter events | 40/40 accepted; Stripe aggregated 31 / 8 / 1 = **$220.00** |
| Invoice | finalized and **paid**, $220.00, 40 charts attributed, reconciles exactly |
| Credit note (invoiced chart) | $5.00 applied to customer balance |
| Duplicate credit | second attempt returned the original credit note — no second credit |
| Pre-invoice failure | meter event **cancelled** in Stripe; no credit note created |
| Webhook | `credit_note.created` received, signature verified, reconciled to the ledger |
| Unsigned webhook | rejected with **HTTP 400** |
| Prepaid checkout ($50, test card) | session `cs_test_a0Ieb…` paid, bound to `cus_Vnhd…` |
| Prepaid grant | one row, one balance transaction `cbtxn_1Um8Kg…` at `-5000` |
| Prepaid replay (same event id, and new id with same session) | no second grant, balance unmoved |
| Reconciliation | Stripe applies **−$68.00** (−$18 quality + −$50 prepaid) to a $26.00 subtotal → amount due **$0.00** |

Three API differences in version `2026-11-18.endive` were found against the live
API and fixed: `billing_cycle_anchor` takes an object, credit notes require
`amount` (not `credit_amount` alone), and Stripe idempotency keys are bound to
the parameters they were first used with.

See [`DEMO.md`](./DEMO.md) for the click-by-click script.

## 8. What is real, and what is synthetic

**Real Stripe test-mode objects** created by this application: customer,
product, 3 billing meters, 3 metered prices, subscription, meter events, meter
event adjustments, invoices, credit notes, customer balance transactions,
webhook deliveries.

**Synthetic demonstration data**: chart ids, patient references, specialties,
payers, CPT/ICD counts, coder references, vendor names, and the seeded
2,400-chart history. Seeded charts are labelled *Seeded demo data* in the UI and
carry **no Stripe object ids** — they were never sent to Stripe.

The guided demo marks provenance explicitly: green = real Stripe object,
grey = synthetic record, amber = simulated locally.

## 9. Known limitations

- **Prepaid credit purchase is verified end to end** (13 Dec 2026, test mode):
  a $50 Checkout Session bound to the ChartLedger customer was paid, the
  `checkout.session.completed` webhook was signature-verified, exactly one
  grant was recorded, and a `-5000` customer balance transaction was created.
  Replaying the event — both with the same event id and with a new event id
  carrying the same session — produced no second grant and did not move the
  balance.
- **Stripe test clocks are not implemented.** Invoicing closes the real
  subscription period instead of advancing a simulated clock.
- **No authentication.** Anyone with the URL can process charts and generate
  invoices in the connected Stripe test account.
- **Not HIPAA-compliant and not for PHI.** Synthetic records only.
- **Meter aggregation latency is visible.** Invoicing is blocked for 20–60 s
  after usage is submitted, by design, rather than producing a $0 invoice.
- **Single tenant.** One hard-coded buyer; no multi-customer routing.
- **Mobile layout is built responsively but has not been verified on a physical
  device.**

## Product Roadmap: AI-assisted Clinical Chart Intelligence

> **Planned — under development. Not part of the current working demo.**
>
> Nothing in this section is implemented in the deployed application. Everything
> described below is intended direction, not shipped behaviour.

ChartLedger today starts at the *outcome*: a chart has already been coded, and
the platform prices it, meters it in Stripe and reconciles quality failures
against it. The next step is to move upstream, into the chart intake and coding
workflow itself.

### Intended workflow

1. **Clinical document ingestion** — synthetic clinical charts in PDF and C-CDA
   formats are uploaded into the platform.
2. **AI-assisted extraction** — encounter context, diagnoses, procedures,
   medications, laboratory findings and documentation gaps are extracted into a
   structured representation.
3. **Evidence-linked coding suggestions** — potential ICD-10-CM codes, each
   carrying the source passage it came from, a confidence signal, and an
   explicit distinction between information that is *documented* and information
   that is *inferred*.
4. **Human-in-the-loop review** — a qualified reviewer accepts, rejects or edits
   each suggestion, with reviewer comments retained as an audit trail.
5. **Outcome-linked billing** — only coding outcomes a reviewer has approved
   enter the existing chart ledger, Stripe usage metering and quality
   reconciliation. Extraction alone never bills a chart.

### Intended demonstration

> Synthetic chart upload → AI extraction → evidence-linked coding suggestions →
> human approval → chart-level billing and quality reconciliation.

### Disclaimers

- This is a **roadmap item, not an implemented feature**.
- **No real patient information or PHI** is used, stored or transmitted.
  Synthetic charts only.
- **AI suggestions are not authoritative coding decisions.** They are proposals
  carrying evidence, not determinations.
- **Human review is required** before any coding outcome is billable.
- Any future workflow involving PHI requires an appropriately approved
  environment and contractual safeguards (BAA, access controls, audit logging
  and retention policy). The current application satisfies none of these and is
  not suitable for PHI.

## 10. Guarantees

- No chart is billed twice — meter event identifiers derive from the chart id.
- No chart is credited twice — pre-flight check, unique credit key, Stripe idempotency key.
- No credit note is created against an invoice that does not exist.
- No charts are attributed to a $0 invoice.
- No fake Stripe success states — failures surface the actual Stripe error.
- No real patient data.
