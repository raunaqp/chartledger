import Link from "next/link";
import { notFound } from "next/navigation";
import { intakeEnabled } from "@/lib/intake-flag";
import { FileText, KeyRound } from "lucide-react";
import {
  Badge,
  Card,
  CardHeader,
  Empty,
  Mono,
  SectionTitle,
  StatCard,
  Table,
  Td,
  Th,
} from "@/components/ui/primitives";
import { IntakeDisclosure } from "@/components/intake-disclosure";
import { IntakeUpload } from "@/components/intake-upload";
import { listDocumentsWithState } from "@/lib/intake";
import { anthropicReport } from "@/lib/anthropic";
import { dateTime, num } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function IntakePage() {
  // Release gate: a disabled deployment must not reveal this interface.
  if (!intakeEnabled()) notFound();

  const [documents, ai] = await Promise.all([
    listDocumentsWithState(50),
    Promise.resolve(anthropicReport()),
  ]);

  const approved = documents.filter((d) => d.approved_chart_id).length;
  const extracted = documents.filter((d) => d.latest_status === "succeeded").length;

  return (
    <div className="space-y-6">
      <SectionTitle sub="Synthetic chart in, evidence-linked coding suggestions out, human review before anything becomes billable.">
        AI Chart Intake
      </SectionTitle>

      <IntakeDisclosure />

      {!ai.keyPresent ? (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-5 py-4">
          <div className="flex gap-3">
            <KeyRound className="mt-0.5 size-4 shrink-0 text-rose-700" />
            <div className="text-xs leading-relaxed text-rose-900">
              <p className="text-[13px] font-semibold">
                ANTHROPIC_API_KEY is not configured — extraction is disabled.
              </p>
              <p className="mt-1">
                ChartLedger will refuse to extract rather than show invented
                results. Add <Mono className="text-rose-900">ANTHROPIC_API_KEY</Mono>{" "}
                to <Mono className="text-rose-900">.env.local</Mono> (local) or
                the Vercel project environment (deployed) and reload. Upload,
                review and approval all work without it; only the model call
                does not.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-xs text-emerald-900">
          Extraction is configured: <Mono>{ai.model}</Mono> at effort{" "}
          <Mono>{ai.effort}</Mono>, called server-side only. The API key is never
          sent to the browser.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Documents ingested"
          value={num(documents.length)}
          sub="Synthetic charts in the intake queue"
          tone="blue"
        />
        <StatCard
          label="Extractions succeeded"
          value={num(extracted)}
          sub="Structured output validated against the schema"
          tone="violet"
        />
        <StatCard
          label="Approved into the ledger"
          value={num(approved)}
          sub="Reviewer-approved outcomes — the only billable ones"
          tone="green"
        />
      </div>

      <Card>
        <CardHeader
          title="Ingest a synthetic chart"
          subtitle="C-CDA XML, PDF or a plain-text note. Uploading extracts nothing and bills nothing."
        />
        <IntakeUpload />
        <div className="border-t border-navy-100 px-5 py-3 text-[11px] leading-relaxed text-navy-500">
          Three Synthea™ C-CDA sample records ship with this repository under{" "}
          <Mono>synthetic-charts/synthea-ccda/</Mono>, with source attribution
          and the Apache-2.0 licence in <Mono>synthetic-charts/README.md</Mono>.
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Intake queue"
          subtitle={`${num(documents.length)} document${documents.length === 1 ? "" : "s"}`}
        />
        {documents.length === 0 ? (
          <Empty>
            No chart documents yet. Upload a Synthea C-CDA record to begin.
          </Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Document</Th>
                <Th>Format</Th>
                <Th>Source</Th>
                <Th>Extractions</Th>
                <Th>Ledger</Th>
                <Th right>Size</Th>
              </tr>
            </thead>
            <tbody>
              {documents.map((d) => (
                <tr key={d.id} className="hover:bg-navy-50/50">
                  <Td>
                    <Link
                      href={`/intake/${d.id}`}
                      className="mono text-[12px] font-medium text-accent-700 hover:underline"
                    >
                      {d.id}
                    </Link>
                    <span className="block max-w-xs truncate text-[11px] text-navy-400">
                      {d.filename} · {dateTime(d.uploaded_at)}
                    </span>
                  </Td>
                  <Td>
                    <Badge tone={d.format === "pdf" ? "amber" : "blue"}>
                      {d.format.toUpperCase()}
                    </Badge>
                    <span className="mt-0.5 block text-[11px] text-navy-400">
                      {d.format === "pdf"
                        ? `${d.page_count ?? "?"} page(s)`
                        : `${d.section_count} section(s)`}
                    </span>
                  </Td>
                  <Td>
                    <span className="block max-w-xs truncate text-[12px] text-navy-600">
                      {d.source_label}
                    </span>
                  </Td>
                  <Td>
                    {d.extraction_count === 0 ? (
                      <Badge tone="slate">None run</Badge>
                    ) : d.latest_status === "succeeded" ? (
                      <Badge tone="green">
                        Succeeded ({d.extraction_count})
                      </Badge>
                    ) : d.latest_status === "failed" ? (
                      <Badge tone="red">Failed ({d.extraction_count})</Badge>
                    ) : (
                      <Badge tone="amber">Running</Badge>
                    )}
                  </Td>
                  <Td>
                    {d.approved_chart_id ? (
                      <Link
                        href={`/charts?id=${d.approved_chart_id}`}
                        className="mono text-[12px] text-accent-700 hover:underline"
                      >
                        {d.approved_chart_id}
                      </Link>
                    ) : (
                      <span className="text-[12px] text-navy-300">
                        Not billable yet
                      </span>
                    )}
                  </Td>
                  <Td right>{(d.byte_size / 1024).toFixed(0)} KB</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <p className="flex items-start gap-2 text-xs text-navy-400">
        <FileText className="mt-0.5 size-3.5 shrink-0" />
        Extraction results and reviewer decisions live in their own tables
        (<Mono>ai_documents</Mono>, <Mono>ai_extractions</Mono>,{" "}
        <Mono>ai_suggestions</Mono>, <Mono>ai_reviews</Mono>,{" "}
        <Mono>ai_approvals</Mono>) and never modify the original chart record.
      </p>
    </div>
  );
}
