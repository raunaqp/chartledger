# ChartLedger — demo voiceover (90–110s)

**Recording target:** 1080p, 16:9, https://chartledger.vercel.app
**Lifecycle chart used on screen:** `CHART-002439` (the only chart with real
Stripe evidence at all seven stages — see note at the end about `CHART-002444`).

---

### 0:00–0:14 — Landing page

> "Healthcare organisations outsource medical coding across borders, but billing
> is based on hours and seats rather than outcomes. An invoice says sixteen
> hundred hours. It doesn't say how many charts were coded, or how many were
> wrong."

### 0:14–0:22 — Click **Explore guided demo**

> "ChartLedger changes that. Every completed chart is assigned a billing
> outcome: auto-coded, human review, or missing documentation."

### 0:22–0:50 — Press **End**, scroll the lifecycle timeline

> "Let's follow one chart. CHART-002439 arrives from a US provider. It's coded
> in Hyderabad, classified auto-coded, and priced at five dollars.
>
> That becomes a real Stripe usage event — keyed to the chart ID, so it can't be
> billed twice. Stripe aggregates the period and issues the invoice.
>
> Then the quality audit fails. Because the chart was already invoiced, Stripe
> issues a credit note. Billed five dollars, credited five dollars."

### 0:50–1:05 — Sidebar → **Billing & Invoices**

> "Our ledger on the left, Stripe's own computed invoice on the right — real
> meter IDs, real price IDs. We never present our arithmetic as Stripe's, and
> the two cover different periods by design."

### 1:05–1:25 — Sidebar → **Quality Audits**

> "Billing is only half the problem. If a chart fails audit after invoicing,
> ChartLedger creates a credit note. If it fails before invoicing, the usage
> event is cancelled instead. Quality accountability becomes part of the
> financial workflow."

### 1:25–1:40 — Sidebar → **Vendor Performance**

> "And buyers can finally see vendor performance: acceptance rates, rework, and
> cost per accepted chart. The cheapest vendor per chart is not the cheapest
> vendor."

### 1:40–1:50 — Hold on the scorecard

> "We don't bill for hours. We bill for outcomes. And when quality fails, the
> financial correction happens automatically."

---

## Note on CHART-002444

`CHART-002444` exists and is visible in the ledger, but it is **auto-coded,
metered, and has not failed an audit** — it has no invoice attribution and no
credit note. Narrating it through "invoice → audit failure → credit note" would
describe events that did not happen.

`CHART-002439` is used instead because every stage is backed by a real Stripe
object: usage event `cl_chart_002439`, invoice `in_1Um6I8SwqI5ZCZdeyvD3JNXd`
(paid, $220.00), credit note `cn_1Um6MPSwqI5ZCZdeCrOt4bD8` (−$5.00).

## Recording rules

- This sequence is **read-only**. It triggers no chart processing, no audit
  failure, no invoice and no credit purchase.
- Do not click **Process charts**, **Generate Stripe invoice**, **Fail audit**,
  or any **Buy credit** button while recording.
- Let each page settle about one second before speaking. Don't narrate over
  navigation.
