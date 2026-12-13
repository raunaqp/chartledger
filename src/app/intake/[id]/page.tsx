import Link from "next/link";
import { intakeEnabled } from "@/lib/intake-flag";
import { notFound } from "next/navigation";
import { ArrowLeft, FlaskConical, Sparkles } from "lucide-react";
import {
  Badge,
  Card,
  CardHeader,
  Empty,
  Mono,
  SectionTitle,
} from "@/components/ui/primitives";
import { ActionButton } from "@/components/actions";
import { IntakeDisclosure } from "@/components/intake-disclosure";
import { IntakeReview } from "@/components/intake-review";
import { listExtractions } from "@/lib/extraction";
import { listReviewEvents, reviewState } from "@/lib/review";
import { anthropicReport } from "@/lib/anthropic";
import { dateTime } from "@/lib/format";
import type {
  ClinicalFinding,
  EvidenceRef,
  LabFinding,
  MedicationFinding,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function IntakeDocumentPage(
  props: PageProps<"/intake/[id]">,
) {
  // Release gate: a disabled deployment must not reveal this interface.
  if (!intakeEnabled()) notFound();

  const { id } = await props.params;
  const state = await reviewState(id);
  if (!state) notFound();

  const [extractions, events, ai] = await Promise.all([
    listExtractions(state.document.id),
    listReviewEvents(state.document.id),
    Promise.resolve(anthropicReport()),
  ]);

  const doc = state.document;
  const extraction = state.extraction;
  const payload = extraction?.payload ?? null;

  return (
    <div className="space-y-6">
      <Link
        href="/intake"
        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-navy-500 hover:text-navy-800"
      >
        <ArrowLeft className="size-3.5" /> Back to intake queue
      </Link>

      <SectionTitle sub={doc.title}>{doc.id}</SectionTitle>

      <IntakeDisclosure />

      <Card>
        <CardHeader
          title="Document"
          subtitle="Stored exactly as uploaded. The original chart record is never modified."
        />
        <div className="grid gap-x-8 gap-y-4 px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Filename" value={<Mono>{doc.filename}</Mono>} />
          <Field
            label="Format"
            value={
              <Badge tone={doc.format === "pdf" ? "amber" : "blue"}>
                {doc.format.toUpperCase()}
              </Badge>
            }
          />
          <Field
            label={doc.format === "pdf" ? "Pages" : "Addressable sections"}
            value={doc.format === "pdf" ? (doc.page_count ?? "unknown") : doc.section_count}
          />
          <Field label="Size" value={`${(doc.byte_size / 1024).toFixed(0)} KB`} />
          <Field label="Ingested" value={dateTime(doc.uploaded_at)} />
          <Field label="SHA-256" value={<Mono className="break-all">{doc.sha256}</Mono>} />
          <Field
            label="Synthetic source"
            value={<span className="text-[12px]">{doc.source_label}</span>}
            wide
          />
        </div>
      </Card>

      <Card>
        <CardHeader
          title="AI-assisted extraction"
          subtitle="Runs server-side against the Anthropic API. Extraction bills nothing by itself."
        />
        <div className="space-y-4 px-5 py-4">
          <div className="flex flex-wrap items-start gap-3">
            {ai.keyPresent ? (
              <ActionButton
                endpoint="/api/intake/extract"
                payload={{ documentId: doc.id }}
                label={extraction ? "Re-run extraction" : "Run AI extraction"}
                pendingLabel="Extracting… this can take a minute"
                variant="primary"
                icon={<Sparkles className="size-3.5" />}
              />
            ) : (
              <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-200 ring-inset">
                <strong>Extraction unavailable.</strong> ANTHROPIC_API_KEY is not
                set on this deployment, so ChartLedger refuses to extract. It
                will not substitute invented output for a model call.
              </div>
            )}
            {doc.format !== "pdf" ? (
              <ActionButton
                endpoint="/api/intake/fixture"
                payload={{ documentId: doc.id }}
                label="Load development fixture"
                pendingLabel="Loading fixture…"
                icon={<FlaskConical className="size-3.5" />}
                confirm="This writes a clearly labelled DEVELOPMENT FIXTURE extraction. It is not AI output, no model is called, and it can never be approved into the chart ledger. Continue?"
              />
            ) : null}
          </div>

          <p className="text-[11px] leading-relaxed text-navy-500">
            Model <Mono>{ai.model}</Mono>, effort <Mono>{ai.effort}</Mono>,
            structured output validated against a schema before anything is
            stored. Transient API failures are retried up to three times; a
            response that fails schema validation is discarded rather than saved.
          </p>

          {extractions.length === 0 ? (
            <p className="text-[12px] text-navy-400">No extraction run yet.</p>
          ) : (
            <ul className="space-y-1.5 text-[12px]">
              {extractions.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={
                      e.status === "succeeded"
                        ? e.is_fixture
                          ? "amber"
                          : "green"
                        : e.status === "failed"
                          ? "red"
                          : "amber"
                    }
                  >
                    #{e.id} {e.status}
                    {e.is_fixture ? " · FIXTURE" : ""}
                  </Badge>
                  <Mono>{e.model}</Mono>
                  <span className="text-navy-500">
                    {e.attempts} attempt(s)
                    {e.latency_ms !== null ? ` · ${(e.latency_ms / 1000).toFixed(1)}s` : ""}
                    {e.input_tokens !== null
                      ? ` · ${e.input_tokens} in / ${e.output_tokens} out tokens`
                      : ""}
                  </span>
                  <span className="ml-auto text-[11px] text-navy-400">
                    {dateTime(e.created_at)}
                  </span>
                  {e.error ? (
                    <span className="w-full text-[12px] text-rose-700">{e.error}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {payload ? (
        <Card>
          <CardHeader
            title="Extracted clinical information"
            subtitle="Every item carries the verbatim passage it came from and whether it is documented or inferred."
          />
          <div className="space-y-5 px-5 py-4">
            <Group title="Encounter">
              <dl className="grid gap-x-8 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                <Pair label="Date" value={payload.encounter.encounter_date} />
                <Pair label="Type" value={payload.encounter.encounter_type} />
                <Pair label="Setting" value={payload.encounter.setting} />
                <Pair label="Provider" value={payload.encounter.provider} />
                <Pair label="Specialty" value={payload.encounter.specialty} />
                <Pair label="Payer" value={payload.encounter.payer} />
                <Pair
                  label="Chief complaint"
                  value={payload.encounter.chief_complaint}
                />
              </dl>
              <EvidenceList refs={payload.encounter.evidence} />
            </Group>

            <Group title="History of present illness">
              {payload.history_of_present_illness.narrative ? (
                <p className="text-[12.5px] leading-relaxed whitespace-pre-wrap text-navy-700">
                  {payload.history_of_present_illness.narrative}
                </p>
              ) : (
                <p className="text-[12.5px] text-amber-800">
                  Not documented. The extraction did not compose one — absence is
                  reported as a documentation gap, not filled in.
                </p>
              )}
              <EvidenceList refs={payload.history_of_present_illness.evidence} />
            </Group>

            <FindingGroup
              title="Relevant medical history"
              items={payload.relevant_medical_history}
            />
            <FindingGroup
              title="Diagnoses and symptoms"
              items={payload.diagnoses_and_symptoms}
            />
            <FindingGroup title="Procedures" items={payload.procedures} />

            <Group title={`Medications (${payload.medications.length})`}>
              {payload.medications.length === 0 ? (
                <Blank />
              ) : (
                <ul className="space-y-2.5">
                  {payload.medications.map((m: MedicationFinding, i: number) => (
                    <li key={i} className="text-[12.5px]">
                      <span className="font-semibold text-navy-800">{m.name}</span>
                      <span className="text-navy-500">
                        {[m.dose, m.route, m.frequency, m.status]
                          .filter(Boolean)
                          .map((x) => ` · ${x}`)
                          .join("")}
                      </span>{" "}
                      <BasisBadge basis={m.basis} />
                      <EvidenceList refs={m.evidence} />
                    </li>
                  ))}
                </ul>
              )}
            </Group>

            <Group title={`Laboratory findings (${payload.laboratory_findings.length})`}>
              {payload.laboratory_findings.length === 0 ? (
                <Blank />
              ) : (
                <ul className="space-y-2.5">
                  {payload.laboratory_findings.map((l: LabFinding, i: number) => (
                    <li key={i} className="text-[12.5px]">
                      <span className="font-semibold text-navy-800">{l.test}</span>
                      <span className="text-navy-500">
                        {[l.value, l.unit, l.reference_range, l.abnormal_flag, l.collected_at]
                          .filter(Boolean)
                          .map((x) => ` · ${x}`)
                          .join("")}
                      </span>{" "}
                      <BasisBadge basis={l.basis} />
                      <EvidenceList refs={l.evidence} />
                    </li>
                  ))}
                </ul>
              )}
            </Group>

            <Group title={`Documentation gaps (${payload.documentation_gaps.length})`}>
              {payload.documentation_gaps.length === 0 ? (
                <Blank />
              ) : (
                <ul className="space-y-2">
                  {payload.documentation_gaps.map((g, i) => (
                    <li
                      key={i}
                      className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900 ring-1 ring-amber-200 ring-inset"
                    >
                      <span className="font-semibold uppercase">{g.category}</span>
                      {g.blocks_coding ? (
                        <Badge tone="red" className="ml-2">
                          Blocks coding
                        </Badge>
                      ) : null}
                      <p className="mt-0.5">{g.description}</p>
                      <p className="mt-0.5 text-amber-700">{g.why_it_matters}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Group>

            <Group title={`Ambiguities and conflicts (${payload.ambiguities.length})`}>
              {payload.ambiguities.length === 0 ? (
                <Blank />
              ) : (
                <ul className="space-y-2">
                  {payload.ambiguities.map((a, i) => (
                    <li
                      key={i}
                      className="rounded-lg bg-navy-50 px-3 py-2 text-[12.5px] text-navy-800"
                    >
                      <p className="font-semibold">{a.description}</p>
                      {a.conflicting_statements.length ? (
                        <ul className="mt-1 space-y-0.5">
                          {a.conflicting_statements.map((c, j) => (
                            <li key={j} className="border-l-2 border-navy-300 pl-2 text-navy-600">
                              {c}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <p className="mt-1 text-navy-600">{a.resolution_needed}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Group>

            {payload.coder_notes ? (
              <Group title="Notes for the coder">
                <p className="text-[12.5px] leading-relaxed whitespace-pre-wrap text-navy-700">
                  {payload.coder_notes}
                </p>
              </Group>
            ) : null}
          </div>
        </Card>
      ) : null}

      {extraction && extraction.status === "succeeded" ? (
        <IntakeReview
          documentId={doc.id}
          suggestions={state.suggestions}
          proposedOutcome={state.proposedOutcome}
          outcomeReasons={state.outcomeReasons}
          blockers={state.blockers}
          pendingCount={state.pendingCount}
          approval={state.approval}
          isFixture={extraction.is_fixture}
        />
      ) : null}

      <Card>
        <CardHeader
          title="Reviewer audit trail"
          subtitle="Every decision, comment, preview and approval, in order. Append-only."
        />
        {events.length === 0 ? (
          <Empty>No reviewer activity recorded yet.</Empty>
        ) : (
          <ul className="divide-y divide-navy-100">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-start gap-2 px-5 py-2.5 text-[12.5px]">
                <Badge
                  tone={
                    e.action === "accept" || e.action === "approve"
                      ? "green"
                      : e.action === "reject"
                        ? "red"
                        : e.action === "edit"
                          ? "violet"
                          : "slate"
                  }
                >
                  {e.action.replace("_", " ")}
                </Badge>
                <span className="text-navy-700">
                  <strong>{e.reviewer}</strong>
                  {e.suggestion_id ? ` · suggestion #${e.suggestion_id}` : ""}
                  {e.comment ? ` — “${e.comment}”` : ""}
                </span>
                {e.before || e.after ? (
                  <span className="mono w-full text-[11px] break-all text-navy-400">
                    {e.before ? `before ${JSON.stringify(e.before)} ` : ""}
                    {e.after ? `after ${JSON.stringify(e.after)}` : ""}
                  </span>
                ) : null}
                <span className="ml-auto shrink-0 text-[11px] text-navy-400">
                  {dateTime(e.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {doc.format !== "pdf" && doc.sections?.length ? (
        <Card>
          <CardHeader
            title="Source document"
            subtitle="The exact text the model was given, with the [S#] markers it was told to cite."
          />
          <div className="space-y-4 px-5 py-4">
            {doc.sections.map((s) => (
              <div key={s.id}>
                <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
                  <Mono>[{s.id}]</Mono> {s.label}
                </p>
                <pre className="mono mt-1 max-h-64 overflow-auto rounded-lg bg-navy-50 px-3 py-2 text-[11px] leading-relaxed whitespace-pre-wrap text-navy-700">
                  {s.text}
                </pre>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------- helpers */

function Field({
  label,
  value,
  wide,
}: {
  label: string;
  value: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={wide ? "sm:col-span-2 lg:col-span-3" : undefined}>
      <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
        {label}
      </p>
      <div className="mt-1 text-[13px] text-navy-800">{value}</div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Blank() {
  return (
    <p className="text-[12.5px] text-navy-400">
      Nothing documented. Absence is reported, not filled in.
    </p>
  );
}

function Pair({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] text-navy-400">{label}</dt>
      <dd className="text-[12.5px] text-navy-800">
        {value || <span className="text-amber-700">not documented</span>}
      </dd>
    </div>
  );
}

function BasisBadge({ basis }: { basis: "documented" | "inferred" }) {
  return (
    <Badge tone={basis === "documented" ? "blue" : "amber"}>
      {basis === "documented" ? "Documented" : "Inferred"}
    </Badge>
  );
}

function EvidenceList({ refs }: { refs: EvidenceRef[] }) {
  if (!refs?.length) return null;
  return (
    <ul className="mt-1.5 space-y-1">
      {refs.map((r, i) => (
        <li
          key={i}
          className="border-l-2 border-accent-200 pl-2 text-[11.5px] leading-relaxed text-navy-600"
        >
          <span className="whitespace-pre-wrap">{r.quote}</span>
          <span className="mono ml-1 text-[10.5px] text-navy-400">
            {r.location}
          </span>
        </li>
      ))}
    </ul>
  );
}

function FindingGroup({
  title,
  items,
}: {
  title: string;
  items: ClinicalFinding[];
}) {
  return (
    <Group title={`${title} (${items.length})`}>
      {items.length === 0 ? (
        <Blank />
      ) : (
        <ul className="space-y-2.5">
          {items.map((f, i) => (
            <li key={i} className="text-[12.5px]">
              <span className="font-semibold text-navy-800">{f.name}</span>
              <span className="text-navy-500">
                {[f.detail, f.status]
                  .filter(Boolean)
                  .map((x) => ` · ${x}`)
                  .join("")}
              </span>{" "}
              <BasisBadge basis={f.basis} />
              <EvidenceList refs={f.evidence} />
            </li>
          ))}
        </ul>
      )}
    </Group>
  );
}
