# ChartLedger

**Every chart has a price. Every quality failure has a credit.**

Usage-based billing and financial reconciliation for cross-border healthcare
outsourcing — built on Stripe Billing.

---

## The problem

US healthcare clinics, RCM firms and medical billing companies outsource medical
coding to India-based service providers. Those contracts are billed by the hour
or by the seat. An invoice says *1,600 hours* without telling the buyer how many
charts were coded, what each chart cost, which charts needed human review, which
failed quality audit, or how much rework they paid for.

## The product

ChartLedger turns outsourced medical coding into **outcome-based, chart-level
billing**. Every chart processed is a priced financial event metered in Stripe.
When the buyer fails a chart in their quality audit, ChartLedger applies the
matching financial correction in Stripe automatically — and never twice.

| Coding outcome | Rate | Stripe billing meter |
| --- | --- | --- |
| Auto-coded | $5.00 / chart | `chartledger_auto_coded_chart` |
| Human review | $8.00 / chart | `chartledger_human_review_chart` |
| Missing documentation | $1.00 / chart | `chartledger_missing_documentation_chart` |

Buyer: **Acme US Billing Services** — a US healthcare billing company, billed in
USD by card. Delivery: three India-based vendor partners in Bengaluru, Hyderabad
and Chennai.

---

## What is real, and what is synthetic

ChartLedger never presents a calculation as a Stripe result.

**Real Stripe test-mode objects**, created by this application:

- 1 customer, 1 product, 3 billing meters, 3 metered recurring prices
- 1 active monthly subscription carrying all three metered price items
- Meter events — one per processed chart, idempotent by chart id
- Meter event adjustments — cancel usage for a chart that fails audit pre-invoice
- Invoices — created by closing the subscription's usage period, then finalized
- Credit notes — issued against finalized invoices when an invoiced chart fails audit
- Customer balance transactions — where credits land and offset the next invoice
- Webhooks — signature-verified, idempotent

**Synthetic demonstration data**: chart ids, specialties, payers, CPT/ICD counts,
coder references, vendor names, and the seeded 2,400-chart history. No real
patient information exists anywhere in this application. Seeded charts are
labelled *Seeded demo data* in the UI and carry no Stripe object ids.

---

## Core workflows

**A · Chart processing** — Process 1 or 10 charts. Each writes a ledger row and
submits a real Stripe meter event. Search by chart id, filter by outcome, audit
status, billing status and period. Every chart is traceable from processing
through meter event, invoice and credit note.

**B · Stripe Billing** — Idempotent provisioning of customer, meters, metered
prices and subscription. Meter events carry an identifier derived from the chart
id, so a retry is rejected by Stripe as a duplicate rather than billed twice.

**C · Monthly invoicing** — Three clearly separated views: (1) ChartLedger's
local ledger preview, (2) Stripe's own computed upcoming invoice, (3) real
finalized Stripe invoices. *Generate Stripe invoice* closes the usage period on
the subscription and finalizes the invoice Stripe issues.

Stripe aggregates meter events asynchronously (20–60 seconds). Invoicing is
blocked until Stripe's own computed upcoming invoice is non-zero, and charts are
never attributed to a $0 invoice — otherwise closing the period too early marks
delivered charts as billed when Stripe charged nothing for them.

**D · Quality audit and automatic credits** — Fail any processed chart:

- *Not yet invoiced* → the chart is withdrawn from billable usage, and if its
  meter event already reached Stripe a **meter event adjustment** cancels that
  usage. No credit note is created, because there is no invoice to credit.
- *Already invoiced* → a real **Stripe credit note** is issued against the
  finalized invoice under a credit key unique to that chart and audit. The credit
  applies to the customer balance and offsets the next invoice.

Duplicate prevention is enforced in three places: a unique `credit_key` column, a
Stripe idempotency key on the credit note request, and a pre-flight check that
returns the original correction instead of issuing a second one.

**E · Vendor performance** — First-pass acceptance, coding accuracy, rework rate,
credits recovered, cost per processed chart and **cost per accepted chart** — the
number that decides which vendor is actually cheaper. All derived from the chart
ledger.

---

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · Stripe Node SDK 23
(API version `2026-11-18.endive`) · Postgres · Vercel.

Stripe secrets are server-side only. There is no authentication — this is a
hackathon demonstration build.

---

## Setup

```bash
npm install
cp .env.example .env.local        # then fill in the values below
npm run dev
```

### 1. Database

Any Postgres instance works; the schema is created automatically on first query.

```
DATABASE_URL=postgresql://user:password@host:5432/chartledger
```

### 2. Stripe test key

Get a **test mode** secret key from
<https://dashboard.stripe.com/test/apikeys>:

```
STRIPE_SECRET_KEY=sk_test_...
```

ChartLedger refuses to pretend: if the key is missing, every page says so and no
action claims success.

### 3. Provision Stripe Billing

Open **Stripe Integration** in the app and click **Provision Stripe Billing**.
This creates the customer, product, three meters, three metered prices and the
subscription — idempotently, so running it again reuses what exists.

### 4. Webhooks

Local:

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
# copy the printed whsec_... into STRIPE_WEBHOOK_SECRET
```

Hosted: add an endpoint at `https://<your-domain>/api/webhooks/stripe` in the
[Stripe dashboard](https://dashboard.stripe.com/test/webhooks) for
`invoice.finalized`, `invoice.paid`, `invoice.payment_failed` and
`credit_note.created`, then set `STRIPE_WEBHOOK_SECRET`.

### 5. Load the demonstration workload

Click **Load demo workload** on the Overview page.

---

## Deployment (Vercel)

```bash
vercel login
vercel link
vercel env add STRIPE_SECRET_KEY production
vercel env add STRIPE_WEBHOOK_SECRET production
vercel env add DATABASE_URL production
vercel --prod
```

The Postgres instance must be reachable from Vercel — a managed Postgres
(Neon, Supabase, RDS) rather than a laptop-local one.

---

## Demo script (2 minutes)

See [`DEMO.md`](./DEMO.md).

---

## Database schema

| Table | Purpose |
| --- | --- |
| `charts` | The chart ledger: outcome, price, billing status, audit status, meter event identifier, invoice id, credit note id |
| `audits` | Every quality audit with its unique `credit_key` and correction status |
| `invoices` | Stripe invoice objects mirrored locally for reconciliation |
| `stripe_events` | Webhook event ids — the idempotency guard |
| `vendors` | India-based delivery partners |
| `config` | Provisioned Stripe object ids |
| `activity` | Ledger and reconciliation event log |

---

## Verified against live Stripe test mode

Confirmed end to end on 13 Dec 2026 against the deployed app:

| Step | Result |
| --- | --- |
| Provisioning | customer, product, 3 meters, 3 metered prices, 1 subscription created |
| Meter events | 40/40 accepted; Stripe aggregated to 31 / 8 / 1 = $220.00 |
| Invoice | `in_…` finalized, paid, $220.00, 40 charts attributed |
| Credit note (invoiced chart) | `cn_…` $5.00, applied to customer balance |
| Duplicate credit | second attempt returned the original credit note; no second credit |
| Pre-invoice failure | meter event cancelled in Stripe; no credit note created |
| Webhook | `credit_note.created` received, signature verified, reconciled |
| Unsigned webhook | rejected with HTTP 400 |

Three API differences in version `2026-11-18.endive` were found against the live
API and fixed: `billing_cycle_anchor` takes an object, credit notes require
`amount` (not `credit_amount` alone), and Stripe idempotency keys are bound to
the parameters they were first used with.

## Guarantees

- No chart is billed twice — meter event identifiers are derived from the chart id.
- No chart is credited twice — unique credit key, Stripe idempotency key, pre-flight check.
- No credit note is created against an invoice that does not exist.
- No fake Stripe success states — failures surface the Stripe error.
- No real patient data.
