# ChartLedger

**Every chart has a price. Every quality failure has a credit.**

Outcome-based billing and quality reconciliation for cross-border healthcare
operations, built on Stripe Billing.

### ▶ [Watch the full product demo — 2 min 24 s](https://github.com/raunaqp/chartledger/blob/main/demo/ChartLedger_Final_Demo.mp4)

The complete product: clinical documentation → AI-assisted coding → human
quality review → outcome-based billing → financial reconciliation. Narrated,
captioned, 1080p. Script and cue timings:
[`demo/voiceover-final.md`](./demo/voiceover-final.md)

> AI Chart Intake is shown in a **controlled local environment** — it is
> disabled in production. Everything else in the video is the live deployment.
> AI suggestions are not clinically validated and require human review.

<sub>Earlier demo (Stripe billing workflow only, 1 min 47 s):
[`demo/ChartLedger_Demo.mp4`](./demo/ChartLedger_Demo.mp4) ·
[`demo/voiceover.md`](./demo/voiceover.md)</sub>

| | |
| --- | --- |
| **Live app** | https://chartledger.vercel.app |
| **Guided walkthrough** | https://chartledger.vercel.app/demo |
| **Final demo video** | [`demo/ChartLedger_Final_Demo.mp4`](./demo/ChartLedger_Final_Demo.mp4) — 2:24 |
| **Earlier demo** | [`demo/ChartLedger_Demo.mp4`](./demo/ChartLedger_Demo.mp4) — 1:47, billing only |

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
| `src/lib/anthropic.ts` | Server-side Anthropic client, model id, retry classification |
| `src/lib/intake.ts` | Synthetic chart ingestion, `[S#]` sectioning, evidence re-matching, `ai_*` schema |
| `src/lib/extraction.ts` | Extraction schema, prompt, model call, validation, persistence |
| `src/lib/extraction-fixture.ts` | Labelled development fixture — never AI output, never billable |
| `src/lib/review.ts` | Reviewer decisions, audit trail, outcome proposal, the one gate into the ledger |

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
| `ai_documents`, `ai_extractions`, `ai_suggestions`, `ai_reviews`, `ai_approvals` | AI chart intake — see *AI-assisted Clinical Chart Intelligence* below |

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
| `ANTHROPIC_API_KEY` | Anthropic key for AI chart extraction. Server-side only. Without it, extraction is disabled and the UI says so. |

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
  Synthetic charts only.
- **AI suggestions are not authoritative coding decisions.** They are proposals
  carrying evidence, not determinations.
- **Human review is required** before any coding outcome is billable.
- Any future workflow involving PHI requires an appropriately approved
  environment and contractual safeguards (BAA, access controls, audit logging
  and retention policy). The current application satisfies none of these and is
  not suitable for PHI.

> **Implementation status.** Stages 1–5 above are now implemented on the branch
> `feature/ai-clinical-chart-extraction`, and live extraction has been verified
> against the Anthropic API. That branch is **not merged and not deployed**, so
> this remains absent from the working demo at
> https://chartledger.vercel.app. See
> *[AI Chart Intake — implemented on this branch](#ai-chart-intake--implemented-on-this-branch)*
> for exactly what is verified and what is not.

## AI Chart Intake — implemented on this branch

> **Implemented on branch `feature/ai-clinical-chart-extraction`. Not merged,
> not deployed, not production-ready.**
>
> Live extraction against the Anthropic API **has been verified** — a real
> `claude-opus-5-5` run over a Synthea C-CDA record produced evidence-linked
> coding suggestions, and a reviewer-approved outcome entered the chart ledger
> without any Stripe call. See *What is verified, and what is not* below for
> the parts that remain unverified.

ChartLedger starts at the *outcome*: a chart has already been coded, and the
platform prices it, meters it in Stripe and reconciles quality failures against
it. **AI Chart Intake** moves upstream, into the chart intake and coding
workflow itself.

```
 Synthetic chart uploaded      (C-CDA XML · PDF · plain-text note)
   └─> parsed into [S#] sections, hashed, stored in ai_documents
        └─> Anthropic API, server-side        (claude-opus-5-5, effort high)
             └─> structured output validated against a schema
                  └─> every quote re-matched against the stored document
                       └─> ai_extractions + ai_suggestions
                            └─> human review: accept / reject / edit / comment
                                 └─> ai_reviews  (append-only audit trail)
                                      └─> reviewer approval
                                           └─> ONE charts row, ONE ai_approvals row
                                                └─> existing ledger, pricing, Stripe metering
```

### The workflow

1. **Clinical document ingestion** — a synthetic chart is uploaded at
   `/intake`. C-CDA XML is parsed into its narrative sections, a plain-text note
   is split on its headings, and a PDF is passed to the model as a native
   document block. Each section gets a stable `[S#]` marker the model is told to
   cite. Uploading extracts nothing and bills nothing.
2. **AI-assisted extraction** — `src/lib/extraction.ts` calls the Anthropic
   Messages API server-side and returns encounter details, history of present
   illness, relevant medical history, diagnoses and symptoms, procedures,
   medications, laboratory findings, documentation gaps and
   ambiguities/conflicts, as schema-validated structured output.
3. **Evidence-linked coding suggestions** — every ICD-10-CM suggestion carries
   its proposed code, description, the verbatim supporting passage, the source
   location, a confidence signal, whether it is **documented** or **inferred**,
   any ambiguity, and what evidence is missing. ChartLedger then re-matches each
   quote against the stored document itself and records whether it was
   **verified**, **not found**, or **not locally verifiable** (PDF sources).
4. **Human-in-the-loop review** — `/intake/<id>` shows the extraction, the
   source evidence per suggestion, and the document text the model was given. A
   named reviewer accepts, rejects or edits each suggestion with comments.
   Every decision is appended to `ai_reviews`.
5. **Outcome-linked billing** — only a reviewer-approved outcome enters the
   chart ledger, at the existing rates (auto-coded $5.00, human review $8.00,
   missing documentation $1.00). Extraction alone never bills anything.

### Evidence or nothing

The extraction prompt forbids proposing a code without a quotable passage, and
the code enforces it: a suggestion that arrives with no supporting text is
discarded with a reason rather than stored. Absence of evidence surfaces as a
**documentation gap**, never as a guess. A reviewer cannot accept a suggestion
whose quote ChartLedger could not find in the document without recording why.

### How the outcome is priced

ChartLedger proposes the outcome from the review state, with its reasoning
shown, and the reviewer may override it:

| Review state | Proposed outcome |
| --- | --- |
| No code survived review | **Missing documentation** — $1.00 |
| Any code edited, inferred, below 75% confidence, carrying unmatched evidence, or any outstanding gap or ambiguity | **Human review** — $8.00 |
| Every code accepted as proposed, each with evidence matched to the document, no gaps or ambiguities outstanding | **Auto-coded** — $5.00 |

### Billed once, or not at all

- `ai_approvals.document_id` is the **primary key**, so one document can only
  ever produce one chart. A second approval returns the first chart id and
  bills nothing again.
- `ai_approvals.chart_id` is **unique**.
- Once a document is approved, its suggestions are frozen and re-extraction is
  refused, so the ledger and the extraction can never disagree.
- Approval makes **no Stripe call**. The chart lands as
  `billing_status = 'pending'` / `meter_event_status = 'not_sent'` — ledger
  first, Stripe second, exactly as for every other chart. The existing,
  operator-initiated **Sync usage to Stripe** is what submits the meter event,
  whose identifier derives from the chart id and so cannot double-bill.
- A **fixture** extraction (below) is refused by approval outright.

### New tables

Extraction results and reviewer decisions live in their own tables and never
modify the original chart record.

| Table | Purpose |
| --- | --- |
| `ai_documents` | The uploaded synthetic chart: format, title, SHA-256, `[S#]` sections, source attribution |
| `ai_extractions` | One row per extraction attempt: status, model, attempts, token usage, latency, validated payload, `is_fixture` |
| `ai_suggestions` | One row per ICD-10-CM suggestion with its evidence, verification result, and the reviewer's decision |
| `ai_reviews` | Append-only audit trail of every accept, reject, edit, comment, preview and approval |
| `ai_approvals` | One row per approved document — the duplicate-billing guard |

### Synthetic data only

Charts are **Synthea™** synthetic patient records (Apache-2.0, © The MITRE
Corporation). Three sample C-CDA documents ship in
[`synthetic-charts/`](./synthetic-charts) with full attribution and the licence
text. Real patient data, de-identified records and **MIMIC-IV** must never be
used. A non-dismissible synthetic-data-only disclosure appears on every intake
screen.

### Anthropic integration

| | |
| --- | --- |
| SDK | `@anthropic-ai/sdk` 1.20.0 |
| Model | `claude-opus-5-5` |
| Effort | `high` (`output_config.effort`) |
| Thinking | adaptive (the model default — not configured) |
| Output | structured output via `output_config.format` + `zodOutputFormat` |
| Transport | streaming (`messages.stream` → `finalMessage()`), `max_tokens` 32,000 |
| Retries | 3 attempts, quadratic backoff, **transient failures only** (429, 408/409, 5xx, connection) — 4xx is never retried |
| Key | `ANTHROPIC_API_KEY`, read in `src/lib/env.ts`, used only in `src/lib/anthropic.ts`. Never serialised into a page, a response body or a client component. |

A response that fails schema validation, hits the output-token ceiling, or is
refused is **discarded**, not stored. The failure is written to the extraction
row and surfaced verbatim in the UI.

**When the key is absent, extraction is disabled and the UI says so.** It does
not substitute invented output.

### The development fixture

`src/lib/extraction-fixture.ts` assembles an extraction from the uploaded
document by string matching so the review interface can be exercised without an
API key. It is labelled a fixture in the code, stored with `is_fixture = true`,
shown behind a red *"DEVELOPMENT FIXTURE — this is not AI output"* banner, and
**refused by approval** — it can never become a billable chart.

### Enabling intake for a controlled demo

AI Chart Intake is an **unauthenticated upload surface that spends Anthropic
credit**, so it is gated server-side and **disabled in production by default**.

| Environment | `INTAKE_ENABLED` | Result |
| --- | --- | --- |
| development | unset | enabled |
| production | unset | **disabled** |
| any | `true` | enabled |
| any | `false` | disabled |

When the gate is closed, `/intake`, `/intake/[id]` and every `/api/intake/*`
route return **404** — not a redirect and not a disabled-looking page. A direct
URL reveals no upload or extraction interface, and the navigation item is absent.
Hiding the nav item is not the control; the 404 is.

To open it deliberately for a demo:

```bash
vercel env add INTAKE_ENABLED production     # value: true
vercel deploy --prod
```

To close it again, set the value to `false` (or remove it) and redeploy.
`INTAKE_ENABLED` is read on the server only — it is never `NEXT_PUBLIC_`, never
reaches the browser, and is not a credential. Billing, audit, Stripe and webhook
routes are untouched by the gate.

### What is verified, and what is not

**Live extraction — verified 13 December 2026, Stripe test mode throughout.**

| | |
| --- | --- |
| Model | `claude-opus-5-5`, effort `high`, structured output |
| Document | Synthea C-CDA R2.1, 9 addressable sections, SHA-256 recorded |
| Result | 1 attempt · 3 ICD-10-CM suggestions · **3/3 evidence re-matched** · 10 documentation gaps · 3 ambiguities |
| Restraint | 12 procedures and 10 immunizations in the source produced only 3 codes; absent fields came back empty rather than filled |
| Review | accept / reject / edit exercised, persisted across a reload, 3 append-only audit rows |
| Ledger | approval created one chart at Human review ($8.00), `billing_status: pending`, `meter_event_status: not_sent` |
| Stripe | **no Stripe API call was made**; balance, credit notes, invoices and balance transactions all unchanged |

A first live attempt failed with HTTP 400 *"The compiled grammar is too large"*
(`req_011ChyVvyBeSWM1TyKTnTCdo`). That was a genuine schema defect, fixed by
splitting extraction into two structured calls rather than by weakening the
output contract.

Also verified: 20/20 checks in
[`scripts/ai-intake-e2e.sh`](./scripts/ai-intake-e2e.sh) — upload validation and
all four rejection paths; C-CDA, PDF and plain-text ingestion; the key-absent
refusal; schema-validated persistence; evidence re-matching; reviewer
accept/reject/edit/comment with their validation rules; the audit trail; outcome
proposal; approval preview producing a real chart draft and rolling back;
fixture approval refused; duplicate-approval guards at both application and
constraint level; `npx tsc --noEmit`; `npm run build`.

**Not verified — read before trusting this feature**

- **ICD-10-CM code-set validation is not implemented.** Codes are checked for
  *shape* only (`J02.0`, `I10`). A well-formed code that does not exist in the
  code set would pass. There is no lookup against a published ICD-10-CM release.
- **Reviewer identity is not authenticated.** The reviewer name is typed into a
  field. The audit trail attests to a *claimed* identity, not a verified one.
  There is no login anywhere in this application.
- **Retry-then-succeed is untested.** The retry classifier is exercised only on
  the non-retryable path (a 401 was correctly not retried). No 429 or 5xx has
  been observed, so recovery after a transient failure has never actually run.
- **PDF evidence verification is limited.** ChartLedger re-matches quotes
  against the stored text for C-CDA and plain-text documents. For PDFs it holds
  no local transcript, so quotes return `unverifiable` and a reviewer must
  comment before accepting one. There is no OCR, and a scanned, text-less PDF
  will yield nothing.
- Prompt caching is not used, there is no evaluation set for extraction quality,
  and C-CDA parsing is regex-based over narrative blocks rather than a real XML
  parse.

### Disclaimers

- **AI suggestions are not authoritative coding decisions.** They are proposals
  carrying evidence, not determinations.
- **Human review is required** before any coding outcome is billable.
- **Synthetic data only — no real patient information or PHI** is used, stored
  or transmitted. Every chart is a Synthea synthetic record.
- Any future workflow involving PHI requires an appropriately approved
  environment and contractual safeguards (BAA, access controls, audit logging
  and retention policy). This application satisfies none of these and is not
  suitable for PHI.

## 10. Guarantees

- No chart is billed twice — meter event identifiers derive from the chart id.
- No chart is credited twice — pre-flight check, unique credit key, Stripe idempotency key.
- No credit note is created against an invoice that does not exist.
- No charts are attributed to a $0 invoice.
- No fake Stripe success states — failures surface the actual Stripe error.
- No real patient data.
