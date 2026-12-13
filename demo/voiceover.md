# ChartLedger — demo voiceover (as recorded)

**Final video:** `demo/ChartLedger_Demo.mp4` — 106.6s · 1920×1080 · H.264 + AAC
**Voice:** macOS `say`, Samantha (en_US), 176 wpm
**Recorded from:** https://chartledger.vercel.app (live production deployment)
**Lifecycle chart shown:** `CHART-002439`

The walkthrough is **navigation-only**. It never clicks Process charts, Fail audit,
Generate invoice or Buy credit, so the recording created no Stripe objects.

| Start | Scene | Narration |
| --- | --- | --- |
| 0:01 | Landing page | Healthcare organisations outsource medical coding across borders. But the billing is based on hours and seats, not outcomes. An invoice says sixteen hundred hours. It doesn't say how many charts were coded, or how many were wrong. |
| 0:17 | Guided demo opens | ChartLedger changes that. Every completed chart is assigned a billing outcome: auto coded, human review, or missing documentation. |
| 0:27 | Chart lifecycle — stages 1–2 | Let's follow a single chart. It arrives from a US healthcare provider, is coded offshore in Hyderabad, and is classified auto coded at five dollars. |
| 0:36 | Chart lifecycle — stages 3–5 | That becomes a real Stripe usage event, keyed to the chart I D so it can never be billed twice. Stripe aggregates the period and issues the invoice. |
| 0:46 | Chart lifecycle — stages 6–7 | Then the quality audit fails. Because the chart was already invoiced, Stripe issues a credit note. Billed five dollars. Credited five dollars. |
| 1:01 | Billing & Invoices | On the billing page, our own ledger sits beside Stripe's computed invoice, with real meter and price identifiers. We never present our arithmetic as Stripe's. |
| 1:16 | Quality Audits | Billing is only half the problem. A chart that fails audit after invoicing receives a credit note. One that fails before invoicing has its usage event cancelled instead. |
| 1:29 | Vendor Performance | And buyers can finally compare vendors on acceptance rate, rework, and cost per accepted chart. The cheapest vendor per chart is not the cheapest vendor. |
| 1:38 | Closing card | We don't bill for hours. We bill for outcomes. And when quality fails, the financial correction happens automatically. |

## How it was produced

1. Narration generated with macOS `say` (Samantha), one file per segment, measured with `ffprobe`.
2. Playwright (Chrome channel, 1920×1080) drove the live site and recorded WebM, logging a cue
   timestamp at the moment each scene was on screen.
3. Title and closing cards rendered as HTML screenshots via Playwright — Homebrew's ffmpeg is
   built without libfreetype, so `drawtext` was unavailable.
4. ffmpeg trimmed the lead-in, laid each narration segment at its exact cue, overlaid the cards
   with alpha fades, and encoded H.264 / AAC.

## Note on CHART-002444

`CHART-002444` is auto-coded and metered but has **not** failed an audit — it has no invoice
attribution and no credit note. Narrating it through "invoice → audit failure → credit note"
would describe events that did not happen. `CHART-002439` is used instead: every stage is backed
by a real Stripe object — usage event `cl_chart_002439`, invoice `in_1Um6I8SwqI5ZCZdeyvD3JNXd`
(paid, $220.00) and credit note `cn_1Um6MPSwqI5ZCZdeCrOt4bD8` (−$5.00).
