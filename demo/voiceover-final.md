# ChartLedger — final product demo

**Video:** `demo/ChartLedger_Final_Demo.mp4` — 143.6s (2:24) · 1920×1080 · H.264 + AAC · 13.2 MB
**Voice:** macOS `say`, Samantha (en_US), 178 wpm
**Recorded from:** the merged `main` branch running locally
**Lifecycle chart:** `AIDOC-000001` → `CHART-002449`

Recording was navigation-only. No Stripe call was made, Sync Usage was never clicked,
and Stripe state is byte-identical before and after.

| Start | Chapter | On-screen caption | Narration |
| --- | --- | --- | --- |
| 0:00 | Landing | Every chart has a price. Every quality failure has a credit. | Every chart has a price. Every quality failure has a credit. ChartLedger is an outcome based billing and quality reconciliation platform for healthcare coding services. |
| 0:11 | Positioning | Healthcare coding is billed by the hour. ChartLedger prices the outcome. | US healthcare companies outsource medical coding and are billed by the hour. ChartLedger prices the outcome instead, and links every quality failure to a financial correction. |
| 0:21 | Chart intake | Chart intake — controlled local demo, disabled in production | It starts with the chart. A synthetic clinical document is ingested, parsed into addressable sections and hashed. This intake runs in a controlled local environment. It is disabled in production. |
| 0:34 | Clinical extraction | Server-side clinical extraction, in two structured passes | Claude extracts the clinical picture on the server: encounter context, diagnoses, procedures, medications and laboratory findings. |
| 0:43 | Documentation gaps | Where documentation is missing, it records a gap — it does not guess | Just as important is what it refuses to do. Where documentation is missing it records a gap rather than inventing evidence. Ten gaps and three ambiguities on this chart. |
| 0:54 | Evidence-linked suggestions | Every code carries its evidence, confidence, and documented-versus-inferred basis | Each coding suggestion carries the exact passage supporting it, the section it came from, a confidence score, and whether the finding was documented or inferred. |
| 1:04 | Human review | A certified coder accepts, rejects or edits — every decision is audited | A certified coder stays in control. Here a code is downgraded because the culture result was never documented. Every decision is kept as an audit trail. |
| 1:14 | Approval → ledger | Only an approved outcome enters the ledger | Only a reviewer approved outcome enters the ledger. This chart priced as human review, at eight dollars. Extraction alone never bills anyone. |
| 1:23 | Overview | Every chart becomes a priced financial event | From there it becomes a financial product. Every chart is a priced event: auto coded, human review, or missing documentation. |
| 1:32 | Stripe metering & invoice | Usage metered in Stripe · ledger and Stripe figures kept distinct | Usage is metered in Stripe across three billing meters, aggregated by Stripe, and issued as a real invoice. Our ledger and Stripe's own figures are shown side by side, never blurred. |
| 1:43 | Prepaid & reconciliation | Prepaid credit, quality credits and usage reconcile on one balance | Prepaid credit bought through Stripe Checkout, quality credits from failed audits, and metered usage all reconcile on a single customer balance. |
| 1:52 | Quality credits | Failed audit after invoicing → credit note. Before invoicing → usage cancelled. | When a chart fails audit after invoicing, Stripe issues a credit note. When it fails before invoicing, the usage event is cancelled instead. The correction is automatic. |
| 2:04 | Vendor economics | Cost per accepted chart — the number buyers actually decide on | And because every chart carries its outcome and its audit result, buyers can finally compare vendors on cost per accepted chart. |
| 2:12 | Closing | We don't bill for hours. We bill for outcomes. | Clinical documentation. AI assisted coding. Human quality review. Outcome based billing. Financial reconciliation. We don't bill for hours. We bill for outcomes. |

## Accuracy statements made on screen

- Title card: *Stripe test mode · synthetic chart data · no PHI*
- Chapters 3–8 carry a persistent **Controlled local demo** label
- Closing card: *AI chart intake shown in a controlled local environment — disabled in production. AI suggestions are not clinically validated and require human review.*

## What is production vs controlled demo

| Shown | Where it runs |
| --- | --- |
| Landing, Overview, Charts, Billing, Quality Audits, Vendor Performance, Guided Demo | **Live production** at https://chartledger.vercel.app |
| AI Chart Intake (`/intake`) | **Controlled local environment only.** Gated by `INTAKE_ENABLED`; production returns 404. |
