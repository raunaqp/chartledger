#!/usr/bin/env bash
# End-to-end verification of the real Stripe integration.
# Usage: BASE=http://localhost:3000 ./scripts/e2e.sh
set -uo pipefail
BASE="${BASE:-http://localhost:3000}"
pass=0; fail=0

step() { printf "\n\033[1m== %s\033[0m\n" "$1"; }
check() { # check <label> <json>
  if printf '%s' "$2" | grep -q '"ok":true'; then
    printf "  \033[32mPASS\033[0m %s\n" "$1"; pass=$((pass+1))
  else
    printf "  \033[31mFAIL\033[0m %s\n" "$1"; pass=$pass; fail=$((fail+1))
  fi
  printf '  %s\n' "$(printf '%s' "$2" | head -c 600)"
}
post() { curl -s -X POST "$BASE$1" -H 'content-type: application/json' -d "${2:-{\}}"; }

step "1. Provision Stripe Billing (idempotent)"
r=$(post /api/stripe/setup); check "setup" "$r"

step "2. Stripe status"
r=$(curl -s "$BASE/api/stripe/status"); check "status" "$r"

step "3. Seed demonstration workload"
r=$(post /api/demo/seed); check "seed" "$r"

step "4. Process 1 chart (real meter event)"
r=$(post /api/charts/process '{"count":1}'); check "process 1" "$r"
CHART_PENDING=$(printf '%s' "$r" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d["charts"][0]["id"])' 2>/dev/null)
echo "  chart: $CHART_PENDING"

step "5. Process 10 charts"
r=$(post /api/charts/process '{"count":10}'); check "process 10" "$r"

step "6. Sync pending usage to Stripe"
r=$(post /api/billing/sync-usage); check "sync usage" "$r"

step "7. Generate + finalize a real Stripe invoice"
r=$(post /api/billing/invoice); check "invoice" "$r"
INVOICED=$(printf '%s' "$r" | python3 -c 'import sys,json;print(json.load(sys.stdin)["invoice"]["invoiceId"])' 2>/dev/null)
echo "  invoice: $INVOICED"

step "8. Fail an invoiced chart -> real Stripe credit note"
CHART_INVOICED=$(curl -s "$BASE/api/charts/eligible" 2>/dev/null | python3 -c 'import sys,json;print(json.load(sys.stdin)["chartId"])' 2>/dev/null)
if [ -z "${CHART_INVOICED:-}" ]; then
  echo "  (resolving an invoiced chart from the audits page)"
  CHART_INVOICED=$(curl -s "$BASE/audits" | grep -oE 'CHART-[0-9]{6}' | head -1)
fi
echo "  chart: $CHART_INVOICED"
r=$(post /api/audits/fail "{\"chartId\":\"$CHART_INVOICED\",\"reason\":\"E/M level unsupported by documented history and MDM\"}")
check "credit note" "$r"

step "9. Duplicate credit guard (same chart again)"
r=$(post /api/audits/fail "{\"chartId\":\"$CHART_INVOICED\",\"reason\":\"E/M level unsupported by documented history and MDM\"}")
if printf '%s' "$r" | grep -q 'already corrected'; then
  printf "  \033[32mPASS\033[0m no second credit issued\n"; pass=$((pass+1))
else
  printf "  \033[31mFAIL\033[0m duplicate guard did not trigger\n"; fail=$((fail+1))
fi
printf '  %s\n' "$(printf '%s' "$r" | head -c 400)"

step "10. Fail a NOT-yet-invoiced chart -> meter event adjustment, no credit note"
r=$(post /api/charts/process '{"count":1}')
FRESH=$(printf '%s' "$r" | python3 -c 'import sys,json;print(json.load(sys.stdin)["charts"][0]["id"])' 2>/dev/null)
r=$(post /api/audits/fail "{\"chartId\":\"$FRESH\",\"reason\":\"Laterality modifier missing on a bilateral procedure\"}")
check "pre-invoice correction" "$r"
if printf '%s' "$r" | grep -q '"creditNoteId":null'; then
  printf "  \033[32mPASS\033[0m no credit note created for an uninvoiced chart\n"; pass=$((pass+1))
else
  printf "  \033[31mFAIL\033[0m a credit note was created without an invoice\n"; fail=$((fail+1))
fi

step "11. Webhook rejects an unsigned request"
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/webhooks/stripe" -d '{}')
if [ "$code" = "400" ] || [ "$code" = "500" ]; then
  printf "  \033[32mPASS\033[0m unsigned webhook rejected (%s)\n" "$code"; pass=$((pass+1))
else
  printf "  \033[31mFAIL\033[0m unsigned webhook accepted (%s)\n" "$code"; fail=$((fail+1))
fi

step "12. Pages render"
for p in "" charts billing audits vendors settings; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/$p")
  if [ "$code" = "200" ]; then
    printf "  \033[32mPASS\033[0m /%s\n" "$p"; pass=$((pass+1))
  else
    printf "  \033[31mFAIL\033[0m /%s -> %s\n" "$p" "$code"; fail=$((fail+1))
  fi
done

printf "\n\033[1m%d passed, %d failed\033[0m\n" "$pass" "$fail"
[ "$fail" -eq 0 ]
