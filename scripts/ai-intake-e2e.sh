#!/usr/bin/env bash
# End-to-end verification of AI-assisted clinical chart intake.
#
# Makes no Stripe call and commits nothing to the chart ledger: the approval
# step runs as a rolled-back preview. Extraction runs only when
# ANTHROPIC_API_KEY is set on the server; otherwise the refusal path is what
# gets verified, and the labelled development fixture drives the review flow.
#
# Usage: BASE=http://localhost:3000 ./scripts/ai-intake-e2e.sh
set -uo pipefail
BASE="${BASE:-http://localhost:3000}"
CHART="${CHART:-synthetic-charts/synthea-ccda/Brain142_Smith67_2f41e489-8f66-3628-d4b9-f9b670e495c4.xml}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
pass=0; fail=0

step() { printf "\n\033[1m== %s\033[0m\n" "$1"; }
ok()   { printf "  \033[32mPASS\033[0m %s\n" "$1"; pass=$((pass+1)); }
bad()  { printf "  \033[31mFAIL\033[0m %s\n" "$1"; fail=$((fail+1)); }

# expect_ok <label> <json>
expect_ok() {
  if printf '%s' "$2" | grep -q '"ok":true'; then ok "$1"; else bad "$1"; fi
  printf '  %s\n' "$(printf '%s' "$2" | head -c 400)"
}
# expect_err <label> <json> <substring>
expect_err() {
  if printf '%s' "$2" | grep -q '"ok":false' && printf '%s' "$2" | grep -qi -- "$3"; then
    ok "$1"
  else
    bad "$1 (wanted failure mentioning: $3)"
  fi
  printf '  %s\n' "$(printf '%s' "$2" | head -c 400)"
}

post()  { curl -s -X POST "$BASE$1" -H 'content-type: application/json' -d "${2:-{\}}"; }
jqp()   { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)" 2>/dev/null; }

step "1. Upload rejection — empty file"
: > "$TMP/empty.xml"
r=$(curl -s -X POST "$BASE/api/intake/upload" -F "file=@$TMP/empty.xml")
expect_err "empty file refused" "$r" "empty"

step "2. Upload rejection — unsupported type"
printf 'id,name\n1,x\n' > "$TMP/data.csv"
r=$(curl -s -X POST "$BASE/api/intake/upload" -F "file=@$TMP/data.csv")
expect_err "unsupported extension refused" "$r" "Unsupported file type"

step "3. Upload rejection — XML that is not a C-CDA"
printf '<?xml version="1.0"?><root><a/></root>' > "$TMP/not-ccda.xml"
r=$(curl -s -X POST "$BASE/api/intake/upload" -F "file=@$TMP/not-ccda.xml")
expect_err "non-C-CDA XML refused" "$r" "ClinicalDocument"

step "4. Upload rejection — fake PDF header"
printf 'not a pdf at all' > "$TMP/fake.pdf"
r=$(curl -s -X POST "$BASE/api/intake/upload" -F "file=@$TMP/fake.pdf")
expect_err "mislabelled .pdf refused" "$r" "PDF header"

step "5. Ingest a Synthea C-CDA chart"
r=$(curl -s -X POST "$BASE/api/intake/upload" \
      -F "file=@$CHART" \
      -F "source=Synthea sample C-CDA (Apache-2.0, MITRE) — e2e run")
expect_ok "C-CDA ingested" "$r"
DOC=$(printf '%s' "$r" | jqp 'd["document"]["id"]')
printf '  document: %s\n' "$DOC"
[ -n "$DOC" ] || { printf "\n\033[31mNo document id — stopping.\033[0m\n"; exit 1; }

step "6. Extraction — honest behaviour for the current key state"
KEYED=$(curl -s "$BASE/api/intake/state?documentId=$DOC" | jqp 'd["anthropic"]["keyPresent"]')
printf '  ANTHROPIC_API_KEY present on server: %s\n' "$KEYED"
r=$(post /api/intake/extract "{\"documentId\":\"$DOC\"}")
if [ "$KEYED" = "True" ]; then
  expect_ok "live extraction ran" "$r"
else
  expect_err "extraction refused without a key" "$r" "ANTHROPIC_API_KEY"
fi

step "7. Load the labelled development fixture (not AI output)"
r=$(post /api/intake/fixture "{\"documentId\":\"$DOC\"}")
expect_ok "fixture written" "$r"

step "8. Evidence traceability of the stored suggestions"
s=$(curl -s "$BASE/api/intake/state?documentId=$DOC")
printf '  %s\n' "$(printf '%s' "$s" | jqp '"suggestions=%d verified=%d not_found=%d unverifiable=%d" % (len(d["suggestions"]), sum(1 for x in d["suggestions"] if x["evidence_verification"]=="verified"), sum(1 for x in d["suggestions"] if x["evidence_verification"]=="not_found"), sum(1 for x in d["suggestions"] if x["evidence_verification"]=="unverifiable"))')"
VERIFIED=$(printf '%s' "$s" | jqp 'sum(1 for x in d["suggestions"] if x["evidence_verification"]=="verified")')
if [ "${VERIFIED:-0}" -ge 1 ]; then
  ok "at least one suggestion has its quote matched back to the document"
else
  bad "no suggestion evidence matched the stored document"
fi
printf '  %s\n' "$(printf '%s' "$s" | jqp '"gaps=%d ambiguities=%d blockers=%s" % (d["counts"]["blockingGaps"], d["counts"]["ambiguities"], d["blockers"])')"
GAPS=$(printf '%s' "$s" | jqp 'len(d["extraction"]["payload"]["documentation_gaps"])')
if [ "${GAPS:-0}" -ge 1 ]; then ok "documentation gaps surfaced ($GAPS)"; else bad "no documentation gaps surfaced"; fi
HPI=$(printf '%s' "$s" | jqp 'len(d["extraction"]["payload"]["history_of_present_illness"]["narrative"])')
if [ "${HPI:-1}" -eq 0 ]; then
  ok "absent HPI left empty rather than composed"
else
  printf '  note: HPI narrative present (%s chars)\n' "$HPI"
fi

SID1=$(printf '%s' "$s" | jqp 'd["suggestions"][0]["id"]')
printf '  first suggestion id: %s\n' "$SID1"

step "9. Reviewer decisions — validation"
r=$(post /api/intake/decide "{\"suggestionId\":$SID1,\"action\":\"accept\",\"reviewer\":\"\"}")
expect_err "decision without a reviewer refused" "$r" "reviewer name is required"

r=$(post /api/intake/decide "{\"suggestionId\":$SID1,\"action\":\"reject\",\"reviewer\":\"A. Rivera, CPC\"}")
expect_err "reject without a reason refused" "$r" "requires a reason"

r=$(post /api/intake/decide "{\"suggestionId\":$SID1,\"action\":\"edit\",\"reviewer\":\"A. Rivera, CPC\",\"code\":\"NOTACODE\",\"comment\":\"x\"}")
expect_err "edit with a malformed ICD-10-CM code refused" "$r" "not shaped like an ICD-10-CM code"

r=$(post /api/intake/decide "{\"suggestionId\":$SID1,\"action\":\"edit\",\"reviewer\":\"A. Rivera, CPC\",\"code\":\"J02.9\",\"comment\":\"Organism not confirmed by culture in this document; coding to unspecified acute pharyngitis.\"}")
expect_ok "edit accepted" "$r"

r=$(post /api/intake/decide "{\"suggestionId\":$SID1,\"action\":\"comment\",\"reviewer\":\"A. Rivera, CPC\",\"comment\":\"Queried provider for the culture result.\"}")
expect_ok "reviewer comment recorded" "$r"

step "10. Decisions persisted and audited"
s=$(curl -s "$BASE/api/intake/state?documentId=$DOC")
printf '  %s\n' "$(printf '%s' "$s" | jqp '"decision=%s final_code=%s by=%s events=%d" % (d["suggestions"][0]["decision"], d["suggestions"][0]["final_code"], d["suggestions"][0]["decided_by"], len(d["reviewEvents"]))')"
DEC=$(printf '%s' "$s" | jqp 'd["suggestions"][0]["decision"]')
FC=$(printf '%s' "$s" | jqp 'd["suggestions"][0]["final_code"]')
EV=$(printf '%s' "$s" | jqp 'len(d["reviewEvents"])')
if [ "$DEC" = "edited" ] && [ "$FC" = "J02.9" ]; then ok "edit persisted"; else bad "edit not persisted"; fi
if [ "${EV:-0}" -ge 2 ]; then ok "audit trail holds $EV event(s)"; else bad "audit trail too short"; fi

step "11. Approval refuses while suggestions are undecided"
PENDING=$(printf '%s' "$s" | jqp 'd["counts"]["pending"]')
if [ "${PENDING:-0}" -ge 1 ]; then
  r=$(post /api/intake/approve "{\"documentId\":\"$DOC\",\"reviewer\":\"A. Rivera, CPC\"}")
  expect_err "approval blocked with undecided suggestions" "$r" "no reviewer decision"
else
  printf '  (all suggestions already decided — skipped)\n'
fi

step "12. Decide every remaining suggestion"
for sid in $(printf '%s' "$s" | jqp '" ".join(str(x["id"]) for x in d["suggestions"] if x["decision"]=="pending")'); do
  r=$(post /api/intake/decide "{\"suggestionId\":$sid,\"action\":\"reject\",\"reviewer\":\"A. Rivera, CPC\",\"comment\":\"Not supported by an encounter-level assessment in this document.\"}")
  expect_ok "suggestion $sid decided" "$r"
done

step "13. Proposed outcome and its reasoning"
s=$(curl -s "$BASE/api/intake/state?documentId=$DOC")
printf '  %s\n' "$(printf '%s' "$s" | jqp '"proposed=%s reasons=%s" % (d["proposedOutcome"], d["outcomeReasons"])')"
PO=$(printf '%s' "$s" | jqp 'd["proposedOutcome"]')
case "$PO" in
  auto_coded|human_review|missing_documentation) ok "outcome proposed: $PO" ;;
  *) bad "no outcome proposed" ;;
esac

step "14. Approval preview — runs the real path, then rolls back"
r=$(post /api/intake/approve "{\"documentId\":\"$DOC\",\"reviewer\":\"A. Rivera, CPC\",\"note\":\"e2e preview\",\"dryRun\":true}")
expect_ok "preview produced a chart draft" "$r"
printf '  %s\n' "$(printf '%s' "$r" | jqp '"chart=%s outcome=%s cents=%d dryRun=%s" % (d["chartId"], d["outcome"], d["billableCents"], d["dryRun"])')"

step "15. A fixture can never be billed"
r=$(post /api/intake/approve "{\"documentId\":\"$DOC\",\"reviewer\":\"A. Rivera, CPC\"}")
expect_err "fixture approval refused" "$r" "fixture"

step "16. Re-extraction is refused once a chart is approved"
printf '  (covered by the approval guard in runExtraction; not exercised here because nothing was committed)\n'

printf "\n\033[1m%d passed, %d failed\033[0m\n" "$pass" "$fail"
printf "Document under test: %s\n" "$DOC"
[ "$fail" -eq 0 ]
