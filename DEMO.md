# ChartLedger — 2 minute demo script

**Live:** https://chartledger.vercel.app

Two ways to demo:

- **Judge, unattended** → send them to https://chartledger.vercel.app and let
  them click **Explore Guided Demo**. Seven steps, ~3 minutes, no account, no
  setup, and nothing they click creates a Stripe charge.
- **You, presenting live** → the script below. Every action hits real Stripe
  test mode.

---

## Before you start

- Open https://chartledger.vercel.app in one tab.
- Open https://dashboard.stripe.com/test/ in a second tab (optional but strong).
- Check the Overview page shows charts and a non-zero gross. If not, click
  **Load demo workload**.

---

## Live script (2 minutes)

### Step 1 · Landing → Overview (15s)

Open the site. Point at the headline and the **Stripe Test Mode** badge, then
click **Explore Dashboard**.

> "Acme US Billing Services outsources medical coding to three India-based
> vendors. 2,400 charts delivered across three closed months — $12,400 gross,
> $450 already returned to them as quality credits. Every one of those charts
> is priced by its coding outcome, not by the hour."

Point at: charts processed · gross billing · quality credits · net payable, and
the outcome distribution (1,800 auto-coded / 400 human review / 200 missing
docs).

### Step 2 · Process 10 charts (20s)

Click **Process 10 charts**.

> "Ten new charts. Ten real Stripe Billing meter events, one per chart, against
> the metered price for its outcome. If Stripe rejected one you'd see the
> error, not a green tick."

### Step 3 · Billing (25s)

Go to **Billing & Invoices**. Click **Sync usage to Stripe** if anything is
pending.

> "Three things we deliberately never blur: our own ledger calculation,
> Stripe's computed upcoming invoice, and real finalized Stripe invoices."

Scroll to **Stripe meter usage** — these counts are read *back out of* Stripe's
meters, with the live meter ids.

### Step 4 · Generate the invoice (25s)

**Wait until the Stripe-computed preview on the right shows a non-zero amount.**
Stripe aggregates meter events asynchronously — 20 to 60 seconds. Use the pause:

> "That's not our arithmetic. That's Stripe aggregating the meter events we just
> sent and pricing them against the metered subscription."

Then click **Generate Stripe invoice** → confirm.

> "That closed the usage period on the Stripe subscription and finalized a real
> invoice. There's the Stripe invoice id — open it in the dashboard."

ChartLedger refuses to invoice while Stripe's own figure is $0, so you cannot
accidentally demo a $0 invoice.

### Step 5 · Quality audits (30s)

Go to **Quality Audits**.

**(a) Fail an already-invoiced chart.** Pick one the selector marks *invoiced*,
choose a reason, click **Fail audit & apply correction**.

> "Already invoiced, so ChartLedger issues a real Stripe credit note against
> that finalized invoice. There's the credit note id."

**(b) Fail the same chart again.**

> "Same chart, same credit key — no second credit. Pre-flight check, a unique
> credit key in the database, and a Stripe idempotency key."

**(c) Process 1 chart, then fail it.**

> "This one hasn't been invoiced. There's nothing to credit, so instead we
> cancel its Stripe meter event — the usage never reaches an invoice. We never
> create a credit note against an invoice that doesn't exist."

### Step 6 · Balance reconciliation (15s)

Back to **Billing**, scroll to **Customer balance**.

> "The credit sits on the Stripe customer balance as a negative amount. Stripe
> applies it to the next invoice automatically."

Optional, and a strong detail: in the **Stripe meter usage** table, Stripe
counts one fewer auto-coded chart than the local ledger. That gap *is* the
cancelled meter event — visible proof the withheld chart never reached Stripe.
The chart itself shows **Usage cancelled in Stripe** on the Charts page.

### Step 7 · Vendor performance (15s)

Go to **Vendor Performance**.

> "The payoff. Cost per *processed* chart versus cost per *accepted* chart. The
> cheapest vendor per chart is not the cheapest vendor — once rework and quality
> credits are priced in, the ranking moves. That's the number an RCM operations
> executive actually buys on."

Close:

> "We don't bill for hours. We bill for outcomes. And when quality fails, the
> financial correction happens automatically."

---

## Guided demo (what a judge sees unattended)

`/demo` — 7 steps, progress bar, next/back, restart, exit to dashboard.

1. **The problem** — hourly invoice vs ChartLedger invoice, side by side.
2. **Chart processing** — three outcomes and prices; 13 synthetic records,
   each expandable to patient reference, payer, codes, vendor, billing status,
   meter event identifier, invoice id and credit note id.
3. **Usage metering** — the three real Stripe meters, their event names, price
   ids, and the live chart counts read back from Stripe.
4. **Invoice** — the real finalized invoice, with a link to open it in Stripe.
5. **Quality audit** — inspect a failed chart, then *simulate* failing any chart.
   The simulation runs entirely in the browser and creates nothing in Stripe.
6. **Financial correction** — the two paths side by side, with the real credit
   note ids and the real cancelled meter event identifier, plus the webhook
   that reconciled them.
7. **Vendor performance** — the four metrics and the closing line.

Provenance is colour-coded throughout: **green** = real Stripe test-mode
object, **grey** = synthetic record, **amber** = simulated locally.

---

## If something fails live

Every action reports what Stripe actually said. If Stripe is unreachable the UI
shows the Stripe error and the chart stays `pending`, retryable with **Sync
usage to Stripe**. Nothing is silently lost and nothing is double-billed.

If **Generate Stripe invoice** refuses with "Stripe has not aggregated the
submitted usage yet" — that is the guard working. Wait for the preview to go
non-zero and try again.

---

## Not implemented (say so if asked)

Prepaid Stripe Checkout top-ups and Stripe test clocks. Both were scoped as
optional; the verified core was prioritised over unverified extras.
