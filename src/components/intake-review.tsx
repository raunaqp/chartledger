"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  FlaskConical,
  Loader2,
  MessageSquare,
  Pencil,
  ShieldCheck,
  TriangleAlert,
  X,
} from "lucide-react";
import Link from "next/link";
import { Badge, Card, CardHeader, Mono } from "@/components/ui/primitives";
import { Button, ResultNote, type ActionResult } from "@/components/actions";
import { OUTCOME_LIST, outcomeSpec } from "@/lib/pricing";
import type { ApprovalRecord, Outcome, SuggestionRecord } from "@/lib/types";
import { cn } from "@/lib/cn";

async function post(endpoint: string, payload: Record<string, unknown>) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok || data.ok !== true) {
    throw new Error(String(data.error ?? `Request failed (${res.status})`));
  }
  return data;
}

function DecisionBadge({ decision }: { decision: SuggestionRecord["decision"] }) {
  if (decision === "accepted") return <Badge tone="green">Accepted</Badge>;
  if (decision === "rejected") return <Badge tone="red">Rejected</Badge>;
  if (decision === "edited") return <Badge tone="violet">Edited by reviewer</Badge>;
  return <Badge tone="amber">Awaiting decision</Badge>;
}

function EvidenceBadge({
  verification,
}: {
  verification: SuggestionRecord["evidence_verification"];
}) {
  if (verification === "verified") {
    return <Badge tone="green">Evidence matched to document</Badge>;
  }
  if (verification === "not_found") {
    return <Badge tone="red">Quote not found in document</Badge>;
  }
  return <Badge tone="amber">Evidence not locally verifiable</Badge>;
}

/* --------------------------------------------------- one suggestion */

function SuggestionCard({
  suggestion,
  reviewer,
  locked,
  onDone,
}: {
  suggestion: SuggestionRecord;
  reviewer: string;
  locked: boolean;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [comment, setComment] = useState(suggestion.reviewer_comment ?? "");
  const [editing, setEditing] = useState(false);
  const [code, setCode] = useState(suggestion.final_code ?? suggestion.code);
  const [description, setDescription] = useState(
    suggestion.final_description ?? suggestion.description,
  );

  async function act(action: "accept" | "reject" | "edit" | "comment") {
    setBusy(action);
    setResult(null);
    try {
      const data = await post("/api/intake/decide", {
        suggestionId: suggestion.id,
        action,
        reviewer,
        comment,
        code: action === "edit" ? code : undefined,
        description: action === "edit" ? description : undefined,
      });
      setResult({ ok: true, message: String(data.message ?? "Recorded.") });
      setEditing(false);
      onDone();
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setBusy(null);
    }
  }

  const confidence =
    suggestion.confidence === null
      ? "—"
      : `${Math.round(suggestion.confidence * 100)}%`;
  const shownCode = suggestion.final_code ?? suggestion.code;

  return (
    <Card
      className={cn(
        "overflow-hidden",
        suggestion.decision === "rejected" && "opacity-70",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-navy-100 px-5 py-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono text-[13px] font-semibold text-navy-900">
              {shownCode}
            </span>
            {suggestion.final_code && suggestion.final_code !== suggestion.code ? (
              <span className="text-[11px] text-navy-400">
                originally <Mono>{suggestion.code}</Mono>
              </span>
            ) : null}
            <Badge tone={suggestion.basis === "documented" ? "blue" : "amber"}>
              {suggestion.basis === "documented" ? "Documented" : "Inferred"}
            </Badge>
            <EvidenceBadge verification={suggestion.evidence_verification} />
            <DecisionBadge decision={suggestion.decision} />
          </div>
          <p className="mt-1 text-[13px] text-navy-700">
            {suggestion.final_description ?? suggestion.description}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
            Confidence
          </p>
          <p className="tnum text-sm font-semibold text-navy-900">{confidence}</p>
        </div>
      </div>

      <div className="space-y-3 px-5 py-4">
        <div>
          <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
            Source evidence
          </p>
          <blockquote className="mt-1.5 border-l-2 border-accent-300 bg-navy-50/60 px-3 py-2 text-[12.5px] leading-relaxed whitespace-pre-wrap text-navy-800">
            {suggestion.supporting_text || "— no passage supplied —"}
          </blockquote>
          <div className="mt-1.5 space-y-0.5 text-[11px] text-navy-500">
            <p>
              Reported location: <Mono>{suggestion.source_location || "—"}</Mono>
            </p>
            <p>
              Matched by ChartLedger:{" "}
              {suggestion.verified_location ? (
                <Mono>{suggestion.verified_location}</Mono>
              ) : suggestion.evidence_verification === "unverifiable" ? (
                <span className="text-amber-700">
                  PDF source — ChartLedger does not hold a local transcript to match against
                </span>
              ) : (
                <span className="text-rose-700">
                  not found anywhere in the stored document text
                </span>
              )}
            </p>
          </div>
        </div>

        {suggestion.rationale ? (
          <Field label="Rationale">{suggestion.rationale}</Field>
        ) : null}
        {suggestion.ambiguity ? (
          <Field label="Ambiguity or conflict" tone="amber">
            {suggestion.ambiguity}
          </Field>
        ) : null}
        {suggestion.missing_evidence ? (
          <Field label="Missing evidence" tone="amber">
            {suggestion.missing_evidence}
          </Field>
        ) : null}

        {suggestion.decided_by ? (
          <p className="text-[11px] text-navy-400">
            Decision recorded by <strong>{suggestion.decided_by}</strong>
            {suggestion.reviewer_comment
              ? ` — “${suggestion.reviewer_comment}”`
              : ""}
          </p>
        ) : null}
      </div>

      {!locked ? (
        <div className="space-y-3 border-t border-navy-100 bg-navy-50/40 px-5 py-3.5">
          {editing ? (
            <div className="grid gap-2 sm:grid-cols-[150px_1fr]">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="J02.0"
                className="mono rounded-lg border border-navy-200 bg-white px-2.5 py-1.5 text-[12px]"
              />
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Code description"
                className="rounded-lg border border-navy-200 bg-white px-2.5 py-1.5 text-[12px]"
              />
            </div>
          ) : null}

          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            placeholder="Reviewer comment — required to reject, to edit, or to accept evidence ChartLedger could not match."
            className="block w-full rounded-lg border border-navy-200 bg-white px-2.5 py-1.5 text-[12px] text-navy-800"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              onClick={() => act("accept")}
              disabled={busy !== null}
            >
              {busy === "accept" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
              Accept
            </Button>
            <Button
              variant="danger"
              onClick={() => act("reject")}
              disabled={busy !== null}
            >
              {busy === "reject" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <X className="size-3.5" />
              )}
              Reject
            </Button>
            {editing ? (
              <Button onClick={() => act("edit")} disabled={busy !== null}>
                {busy === "edit" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Pencil className="size-3.5" />
                )}
                Save edit
              </Button>
            ) : (
              <Button onClick={() => setEditing(true)} disabled={busy !== null}>
                <Pencil className="size-3.5" />
                Edit code
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => act("comment")}
              disabled={busy !== null}
            >
              {busy === "comment" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <MessageSquare className="size-3.5" />
              )}
              Comment only
            </Button>
          </div>

          {result ? <ResultNote result={result} /> : null}
        </div>
      ) : null}
    </Card>
  );
}

function Field({
  label,
  children,
  tone,
}: {
  label: string;
  children: React.ReactNode;
  tone?: "amber";
}) {
  return (
    <div>
      <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
        {label}
      </p>
      <p
        className={cn(
          "mt-1 text-[12.5px] leading-relaxed",
          tone === "amber" ? "text-amber-800" : "text-navy-700",
        )}
      >
        {children}
      </p>
    </div>
  );
}

/* ------------------------------------------------------- the panel */

export function IntakeReview({
  documentId,
  suggestions,
  proposedOutcome,
  outcomeReasons,
  blockers,
  pendingCount,
  approval,
  isFixture,
}: {
  documentId: string;
  suggestions: SuggestionRecord[];
  proposedOutcome: Outcome;
  outcomeReasons: string[];
  blockers: string[];
  pendingCount: number;
  approval: ApprovalRecord | null;
  isFixture: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [reviewer, setReviewer] = useState("");
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState<Outcome>(proposedOutcome);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);

  const locked = Boolean(approval);
  const refresh = () => startTransition(() => router.refresh());

  async function approve(dryRun: boolean) {
    setBusy(dryRun ? "preview" : "approve");
    setResult(null);
    try {
      const data = await post("/api/intake/approve", {
        documentId,
        reviewer,
        outcome,
        note,
        dryRun,
      });
      setResult({ ok: true, message: String(data.message ?? "Done.") });
      if (!dryRun) refresh();
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setBusy(null);
    }
  }

  const spec = outcomeSpec(outcome);

  return (
    <div className="space-y-5">
      {isFixture ? (
        <div className="rounded-xl border-2 border-dashed border-rose-400 bg-rose-50 px-5 py-4">
          <div className="flex gap-3">
            <FlaskConical className="mt-0.5 size-4 shrink-0 text-rose-700" />
            <div className="text-xs leading-relaxed text-rose-900">
              <p className="text-[13px] font-semibold">
                DEVELOPMENT FIXTURE — this is not AI output.
              </p>
              <p className="mt-1">
                No Claude model produced anything on this screen. The content was
                assembled by string matching in{" "}
                <Mono className="text-rose-900">src/lib/extraction-fixture.ts</Mono>{" "}
                so the review interface can be exercised while{" "}
                <Mono className="text-rose-900">ANTHROPIC_API_KEY</Mono> is
                unset. A fixture extraction can be previewed but is{" "}
                <strong>refused by approval</strong> and can never become a
                billable chart.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <Card>
        <CardHeader
          title="Reviewer"
          subtitle="Every accept, reject, edit, comment and approval is stored against this name as an audit trail."
        />
        <div className="px-5 py-4">
          <input
            value={reviewer}
            onChange={(e) => setReviewer(e.target.value)}
            placeholder="e.g. A. Rivera, CPC"
            disabled={locked}
            className="block w-full max-w-sm rounded-lg border border-navy-200 bg-white px-3 py-2 text-[13px] text-navy-800 disabled:bg-navy-50"
          />
          {!reviewer.trim() && !locked ? (
            <p className="mt-1.5 text-[11px] text-amber-700">
              A reviewer name is required before any decision can be recorded.
            </p>
          ) : null}
        </div>
      </Card>

      <div className="space-y-4">
        <h2 className="text-sm font-semibold tracking-tight text-navy-900">
          Evidence-linked ICD-10-CM suggestions ({suggestions.length})
        </h2>
        {suggestions.length === 0 ? (
          <Card>
            <p className="px-5 py-8 text-center text-sm text-navy-400">
              No code was proposed for this chart. Where documentation does not
              support a code, the extraction records a documentation gap instead
              of guessing.
            </p>
          </Card>
        ) : (
          suggestions.map((s) => (
            <SuggestionCard
              key={s.id}
              suggestion={s}
              reviewer={reviewer}
              locked={locked}
              onDone={refresh}
            />
          ))
        )}
      </div>

      <Card>
        <CardHeader
          title="Approve the coding outcome"
          subtitle="Only a reviewer-approved outcome enters the chart ledger. Approval writes one chart row at the existing outcome rate and makes no Stripe call."
        />
        <div className="space-y-4 px-5 py-4">
          <div className="rounded-lg bg-navy-50 px-3 py-2.5">
            <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
              ChartLedger proposes
            </p>
            <p className="mt-0.5 text-[13px] font-semibold text-navy-900">
              {outcomeSpec(proposedOutcome).label} · $
              {(outcomeSpec(proposedOutcome).unitAmountCents / 100).toFixed(2)} per chart
            </p>
            <ul className="mt-1.5 space-y-0.5 text-[12px] text-navy-600">
              {outcomeReasons.map((r, i) => (
                <li key={i}>· {r}</li>
              ))}
            </ul>
          </div>

          {blockers.length ? (
            <div className="rounded-lg bg-amber-50 px-3 py-2.5 ring-1 ring-amber-200 ring-inset">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-amber-800 uppercase">
                <TriangleAlert className="size-3.5" /> Blocking approval
              </p>
              <ul className="mt-1 space-y-0.5 text-[12px] text-amber-900">
                {blockers.map((b, i) => (
                  <li key={i}>· {b}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {approval ? (
            <div className="rounded-lg bg-emerald-50 px-3 py-2.5 text-[12px] text-emerald-900 ring-1 ring-emerald-200 ring-inset">
              <p className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="size-3.5" /> Approved into the chart ledger
              </p>
              <p className="mt-1">
                {documentId} → <Mono>{approval.chart_id}</Mono> ·{" "}
                {outcomeSpec(approval.outcome).label} · $
                {(approval.billable_cents / 100).toFixed(2)} · approved by{" "}
                {approval.reviewer}. The document id is the primary key of{" "}
                <Mono>ai_approvals</Mono>, so this chart cannot enter the ledger
                a second time.
              </p>
              <Link
                href={`/charts?id=${approval.chart_id}`}
                className="mt-1.5 inline-block font-semibold underline"
              >
                Open {approval.chart_id} in the chart ledger →
              </Link>
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
                    Outcome to bill
                  </span>
                  <select
                    value={outcome}
                    onChange={(e) => setOutcome(e.target.value as Outcome)}
                    className="mt-1.5 block w-full rounded-lg border border-navy-200 bg-white px-3 py-2 text-[13px] text-navy-800"
                  >
                    {OUTCOME_LIST.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label} — ${(o.unitAmountCents / 100).toFixed(2)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
                    Approval note
                  </span>
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional — kept on the approval record"
                    className="mt-1.5 block w-full rounded-lg border border-navy-200 bg-white px-3 py-2 text-[13px] text-navy-800"
                  />
                </label>
              </div>

              <p className="text-[11px] text-navy-500">
                Approving books this chart as <strong>{spec.label}</strong> at $
                {(spec.unitAmountCents / 100).toFixed(2)} with billing status{" "}
                <em>pending</em>. No Stripe meter event is submitted by this
                action.
              </p>

              <div className="flex flex-col items-start gap-2">
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => approve(true)} disabled={busy !== null}>
                    {busy === "preview" ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : null}
                    Preview (rolled back)
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() => approve(false)}
                    disabled={busy !== null || pendingCount > 0 || isFixture}
                  >
                    {busy === "approve" ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="size-3.5" />
                    )}
                    Approve into chart ledger
                  </Button>
                </div>
                {result ? <ResultNote result={result} /> : null}
              </div>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
