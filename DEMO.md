# ChartLedger — 2 minute demo script

**Setup before the demo:** Stripe test key configured, Stripe Billing
provisioned in Settings, demo workload loaded, dev server or deployment open on
the Overview page.

---

### Step 1 · Overview (15s)

> "Acme US Billing Services outsources medical coding to three India-based
> vendors. They've had 2,430 charts delivered. ChartLedger prices every single
> chart by its coding outcome — $12,400 gross, $450 already returned as quality
> credits."

Point at: charts processed, gross billing, quality credits, net payable, and the
outcome distribution — 1,800 auto-coded, 400 human review, 200 missing docs.

### Step 2 · Process 10 charts (20s)

Click **Process 10 charts**.

> "Ten new charts, ten real Stripe Billing meter events — one per chart, against
> the metered price for its outcome. If Stripe rejected one, you'd see the error,
> not a green tick."

### Step 3 · Billing (25s)

Open **Billing & Invoices**. Click **Sync usage to Stripe** if anything is pending.

> "Three separate things, deliberately never blurred: our local ledger
> calculation, Stripe's own computed upcoming invoice for the metered
> subscription, and real finalized Stripe invoices. These are the live meter ids
> and price ids."

Point at the Stripe meter usage table — usage read *back out of* Stripe.

### Step 4 · Generate the invoice (25s)

**Wait for the Stripe-computed preview on the right to show a non-zero amount**
before clicking. Stripe aggregates meter events asynchronously — it takes
20–60 seconds. Use the pause: point at the preview filling in.

> "That's not our arithmetic — that's Stripe aggregating the meter events we
> just sent and pricing them against the metered subscription."

Then click **Generate Stripe invoice** → confirm.

ChartLedger refuses to invoice while Stripe's own figure is still $0, so you
cannot accidentally demo a $0 invoice.

> "That closed the usage period on the Stripe subscription and finalized a real
> invoice. There's the Stripe invoice id — open it in the dashboard."

### Step 5 · Quality audits (30s)

Open **Quality Audits**.

Fail an **invoiced** chart (Scenario 2):

> "This chart has already been invoiced. ChartLedger issues a real Stripe credit
> note against that finalized invoice — here's the credit note id."

Fail a **not-yet-invoiced** chart (Scenario 1):

> "This one hasn't been invoiced. There's nothing to credit, so instead
> ChartLedger cancels the Stripe meter event — the usage never reaches an
> invoice. No credit note against an invoice that doesn't exist."

Then click **Fail audit** on the same chart again:

> "Same chart, same credit key — no second credit. Unique credit key, Stripe
> idempotency key, and a pre-flight check."

### Step 6 · Balance reconciliation (15s)

Back to **Billing**, scroll to customer balance.

> "The credit sits on the Stripe customer balance as a negative amount. Stripe
> applies it to the next invoice automatically — look at the upcoming invoice
> preview above: customer balance applied."

### Step 7 · Vendor performance (15s)

Open **Vendor Performance**.

Also worth pointing at on the Billing page: the **Stripe meter usage** table
shows one fewer auto-coded chart than the local ledger count. That gap is the
cancelled meter event from Scenario 1 — proof the usage never reached Stripe.

> "The payoff. Cost per *processed* chart versus cost per *accepted* chart. The
> cheapest vendor per chart isn't the cheapest vendor — once you price rework and
> quality credits, the ranking changes. That's the number an RCM operations
> executive actually buys on."

---

## If something fails live

Every action reports what Stripe actually said. If Stripe is unreachable, the UI
shows the Stripe error and the chart stays in a `pending` state that can be
retried with **Sync usage to Stripe** — nothing is silently lost and nothing is
double-billed.
