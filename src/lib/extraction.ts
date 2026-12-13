import { z } from "zod/v4";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type Anthropic from "@anthropic-ai/sdk";
import {
  anthropic,
  describeAnthropicError,
  isRetryableAnthropicError,
  EXTRACTION_EFFORT,
  EXTRACTION_MAX_TOKENS,
  EXTRACTION_MODEL,
} from "./anthropic";
import { anthropicConfigured } from "./env";
import { aiOne, aiQuery, getDocument, verifyEvidence } from "./intake";
import type {
  ChartDocument,
  ClinicalExtraction,
  CodeSuggestion,
  ExtractionRecord,
  SuggestionRecord,
} from "./types";

/* ------------------------------------------------------------- schema */

/**
 * The structured-output contract. Every field is required and every absent
 * value is the empty string — a nullable schema would let "unknown" and
 * "not documented" blur together, and that distinction is the whole point.
 */
const evidenceRef = z.object({
  quote: z
    .string()
    .describe(
      "A verbatim passage copied character-for-character from the document. Never paraphrase.",
    ),
  location: z
    .string()
    .describe("The [S#] marker and section title the quote was copied from."),
});

const basis = z
  .enum(["documented", "inferred"])
  .describe(
    "documented = the document states this explicitly. inferred = a clinically reasonable reading that the document does not state.",
  );

const finding = z.object({
  name: z.string(),
  detail: z.string().describe("Empty string if the document does not state it."),
  status: z.string().describe("e.g. active, resolved, historical. Empty if absent."),
  basis,
  evidence: z.array(evidenceRef),
});

const medication = z.object({
  name: z.string(),
  dose: z.string(),
  route: z.string(),
  frequency: z.string(),
  status: z.string(),
  basis,
  evidence: z.array(evidenceRef),
});

const lab = z.object({
  test: z.string(),
  value: z.string(),
  unit: z.string(),
  reference_range: z.string(),
  abnormal_flag: z.string(),
  collected_at: z.string(),
  basis,
  evidence: z.array(evidenceRef),
});

const gap = z.object({
  category: z
    .string()
    .describe("e.g. history, examination, assessment, laterality, acuity, payer."),
  description: z.string(),
  why_it_matters: z.string().describe("What coding decision this blocks or weakens."),
  blocks_coding: z.boolean(),
});

const ambiguity = z.object({
  description: z.string(),
  conflicting_statements: z.array(z.string()),
  resolution_needed: z.string(),
});

const suggestion = z.object({
  code: z.string().describe("An ICD-10-CM code, e.g. J02.0."),
  description: z.string().describe("The ICD-10-CM description for that code."),
  supporting_text: z
    .string()
    .describe(
      "The verbatim passage from the document that supports this code. Must be copied exactly. Never empty — if there is no supporting passage, do not propose a code at all.",
    ),
  source_location: z.string().describe("The [S#] marker, section title and page if known."),
  confidence: z.number().describe("0.0 to 1.0."),
  basis,
  rationale: z.string(),
  ambiguity: z
    .string()
    .describe("Any ambiguity or conflict affecting this code. Empty if none."),
  missing_evidence: z
    .string()
    .describe(
      "What documentation would be needed to raise this code's specificity or confidence. Empty if nothing is missing.",
    ),
});

/**
 * The extraction runs as two structured calls rather than one.
 *
 * Anthropic compiles a structured-output schema into a grammar, and the single
 * combined schema exceeded the size the API will compile
 * ("The compiled grammar is too large"). Splitting clinical extraction from
 * coding suggestions halves each grammar and lets the coding pass reason over
 * the findings the first pass established. The two responses are merged back
 * into one `ClinicalExtractionParsed`, so nothing downstream changes.
 */
export const clinicalCoreSchema = z.object({
  encounter: z.object({
    encounter_date: z.string(),
    encounter_type: z.string(),
    setting: z.string(),
    provider: z.string(),
    specialty: z.string(),
    payer: z.string(),
    chief_complaint: z.string(),
    evidence: z.array(evidenceRef),
  }),
  history_of_present_illness: z.object({
    narrative: z
      .string()
      .describe(
        "The HPI as the document records it. Empty string if the document contains no HPI — do not compose one.",
      ),
    evidence: z.array(evidenceRef),
  }),
  relevant_medical_history: z.array(finding),
  diagnoses_and_symptoms: z.array(finding),
  procedures: z.array(finding),
  medications: z.array(medication),
  laboratory_findings: z.array(lab),
  documentation_gaps: z.array(gap),
  ambiguities: z.array(ambiguity),
  coder_notes: z.string(),
});

export const codingSuggestionsSchema = z.object({
  icd10cm_suggestions: z.array(suggestion),
});

export const clinicalExtractionSchema = z.object({
  encounter: z.object({
    encounter_date: z.string(),
    encounter_type: z.string(),
    setting: z.string(),
    provider: z.string(),
    specialty: z.string(),
    payer: z.string(),
    chief_complaint: z.string(),
    evidence: z.array(evidenceRef),
  }),
  history_of_present_illness: z.object({
    narrative: z
      .string()
      .describe(
        "The HPI as the document records it. Empty string if the document contains no HPI — do not compose one.",
      ),
    evidence: z.array(evidenceRef),
  }),
  relevant_medical_history: z.array(finding),
  diagnoses_and_symptoms: z.array(finding),
  procedures: z.array(finding),
  medications: z.array(medication),
  laboratory_findings: z.array(lab),
  documentation_gaps: z.array(gap),
  ambiguities: z.array(ambiguity),
  icd10cm_suggestions: z.array(suggestion),
  coder_notes: z.string(),
});

export type ClinicalExtractionParsed = z.infer<typeof clinicalExtractionSchema>;

/* ------------------------------------------------------------- prompt */

const SYSTEM_PROMPT = `You are assisting a certified medical coder (CPC) who is reviewing a clinical chart for ICD-10-CM coding. Every document you will ever see in this system is synthetic test data. You are producing *proposals carrying evidence*, not coding determinations. A human coder accepts, edits or rejects everything you output.

Rules you must not break:

1. EVIDENCE OR NOTHING. Every diagnosis, procedure, medication, laboratory finding and code suggestion must carry at least one verbatim quote copied character-for-character out of the document, together with the [S#] marker of the section it came from. Do not paraphrase inside a quote. Do not stitch together text from two places into one quote.

2. NEVER INVENT A CODE TO FILL A GAP. If the documentation does not support a code, the correct output is a documentation gap, not a guess. An incomplete code list with honest gaps is correct; a complete code list built on inference is a failure. Do not propose a code whose supporting_text you cannot quote.

3. DOCUMENTED VERSUS INFERRED. Mark something "documented" only when the document states it. Anything you concluded, however reasonable, is "inferred". A code derived from a medication, a lab value or a procedure rather than from a stated diagnosis is inferred.

4. SPECIFICITY. Prefer the code the documentation actually supports over a more specific code it does not. When a more specific code would need documentation that is absent (laterality, acuity, episode, severity, causative organism, manifestation), code to what is documented and record exactly what is missing in missing_evidence.

5. CONFLICTS. Where the document contradicts itself, or a diagnosis is stated in one section and contradicted in another, record it under ambiguities with the conflicting statements quoted, and reflect it in the affected suggestion's ambiguity field.

6. ABSENCE. Where the document does not state a field, return an empty string. Never fill a field with a plausible value, a placeholder, "unknown", or "N/A".

7. SCOPE. Longitudinal records contain many encounters. Extract the chart as a whole, but say in encounter.encounter_type when the document is a longitudinal summary rather than a single encounter, and record that as a documentation gap if it prevents encounter-level coding.

Return only the structured object the schema describes.`;

function userPrompt(doc: ChartDocument): string {
  const header = [
    `Document id: ${doc.id}`,
    `Filename: ${doc.filename}`,
    `Format: ${doc.format.toUpperCase()}`,
    `Title: ${doc.title}`,
    `Provenance: ${doc.source_label}`,
    doc.page_count ? `Pages: ${doc.page_count}` : null,
    doc.section_count ? `Addressable sections: ${doc.section_count}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  if (doc.format === "pdf") {
    return `${header}

The chart is attached as a PDF. Cite source locations by page number, for example "p. 2 — Assessment and Plan".

Extract the chart according to the rules.`;
  }

  return `${header}

The chart follows. Each section is introduced by an [S#] marker; cite those markers in every source_location and evidence location.

<chart>
${doc.content}
</chart>

Extract the chart according to the rules.`;
}

/* ----------------------------------------------------- normalisation */

/** ICD-10-CM: a letter, two alphanumerics, then up to four more after a dot. */
const ICD10CM = /^[A-TV-Z][0-9][0-9AB](?:\.[0-9A-TV-Z]{1,4})?$/;

export function isIcd10cmShaped(code: string): boolean {
  return ICD10CM.test(code.trim().toUpperCase());
}

/**
 * Tightens the model's output before it is persisted: clamps confidence,
 * normalises codes, drops codes with no quoted support, and de-duplicates.
 * Anything dropped or questioned is reported, never silently corrected.
 */
export function normaliseSuggestions(raw: CodeSuggestion[]): {
  suggestions: CodeSuggestion[];
  dropped: string[];
} {
  const out: CodeSuggestion[] = [];
  const dropped: string[] = [];
  const seen = new Set<string>();

  for (const s of raw) {
    const code = (s.code ?? "").trim().toUpperCase();
    if (!code) {
      dropped.push("A suggestion arrived with no code and was discarded.");
      continue;
    }
    if (!(s.supporting_text ?? "").trim()) {
      dropped.push(
        `${code} arrived with no supporting passage and was discarded — a code without evidence is a documentation gap, not a suggestion.`,
      );
      continue;
    }
    if (seen.has(code)) {
      dropped.push(`${code} was proposed more than once; the duplicate was discarded.`);
      continue;
    }
    seen.add(code);

    const notes = [s.ambiguity?.trim() ?? ""];
    if (!isIcd10cmShaped(code)) {
      notes.push(
        `${code} is not shaped like an ICD-10-CM code, so ChartLedger could not validate its format.`,
      );
    }

    out.push({
      ...s,
      code,
      confidence: Math.min(1, Math.max(0, Number(s.confidence) || 0)),
      ambiguity: notes.filter(Boolean).join(" "),
    });
  }

  return { suggestions: out, dropped };
}

/* -------------------------------------------------------- model call */

export interface ExtractionOptions {
  /** Attempts, including the first. Retries only cover transient failures. */
  maxAttempts?: number;
}

interface ModelRun {
  payload: ClinicalExtraction;
  inputTokens: number | null;
  outputTokens: number | null;
  attempts: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function callStructured<T>(
  schema: Parameters<typeof zodOutputFormat>[0],
  content: Anthropic.ContentBlockParam[],
  maxAttempts: number,
  onAttempt: (n: number) => Promise<void>,
  label: string,
): Promise<{ parsed: T; inputTokens: number | null; outputTokens: number | null; attempts: number }> {
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await onAttempt(attempt);
    try {
      // Streaming because max_tokens is large; finalMessage() still carries
      // parsed_output for a zodOutputFormat request.
      const stream = anthropic().messages.stream({
        model: EXTRACTION_MODEL,
        max_tokens: EXTRACTION_MAX_TOKENS,
        system: SYSTEM_PROMPT,
        output_config: {
          effort: EXTRACTION_EFFORT,
          format: zodOutputFormat(schema),
        },
        messages: [{ role: "user", content }],
      });
      const message = await stream.finalMessage();

      if (message.stop_reason === "refusal") {
        throw new Error(
          `The model declined the ${label} pass (${message.stop_details?.category ?? "no category"}). Nothing was extracted.`,
        );
      }
      if (message.stop_reason === "max_tokens") {
        throw new Error(
          `The ${label} pass hit the ${EXTRACTION_MAX_TOKENS.toLocaleString("en-US")} output-token ceiling before finishing, so the extraction is incomplete and was discarded.`,
        );
      }
      if (!message.parsed_output) {
        throw new Error(
          `The model's ${label} response did not validate against the schema, so it was discarded rather than stored.`,
        );
      }

      return {
        parsed: message.parsed_output as T,
        inputTokens: message.usage?.input_tokens ?? null,
        outputTokens: message.usage?.output_tokens ?? null,
        attempts: attempt,
      };
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isRetryableAnthropicError(err)) {
        await sleep(1_000 * attempt * attempt);
        continue;
      }
      throw new Error(describeAnthropicError(err));
    }
  }
  throw new Error(describeAnthropicError(lastError));
}

/** Compact view of pass 1, given to pass 2 so codes are grounded in findings. */
function findingsDigest(core: z.infer<typeof clinicalCoreSchema>): string {
  const line = (f: { name: string; detail: string; status: string; basis: string }) =>
    `- ${f.name}${f.detail ? ` — ${f.detail}` : ""}${f.status ? ` (${f.status})` : ""} [${f.basis}]`;
  return [
    `Encounter: ${core.encounter.encounter_type || "not stated"} · ${core.encounter.encounter_date || "undated"}`,
    "",
    "Diagnoses and symptoms:",
    ...core.diagnoses_and_symptoms.map(line),
    "",
    "Relevant medical history:",
    ...core.relevant_medical_history.map(line),
    "",
    "Procedures:",
    ...core.procedures.map(line),
    "",
    "Documentation gaps already recorded:",
    ...core.documentation_gaps.map((g) => `- ${g.category}: ${g.description}`),
    "",
    "Ambiguities already recorded:",
    ...core.ambiguities.map((a) => `- ${a.description}`),
  ].join("\n");
}

async function callModel(
  doc: ChartDocument,
  maxAttempts: number,
  onAttempt: (n: number) => Promise<void>,
): Promise<ModelRun> {
  const docContent: Anthropic.ContentBlockParam[] = [];
  if (doc.format === "pdf") {
    if (!doc.pdf_base64) {
      throw new Error(
        `Document ${doc.id} is a PDF but no PDF bytes were stored, so it cannot be sent to the model.`,
      );
    }
    docContent.push({
      type: "document",
      source: {
        type: "base64",
        media_type: "application/pdf",
        data: doc.pdf_base64,
      },
    });
  }
  docContent.push({ type: "text", text: userPrompt(doc) });

  // Pass 1 — clinical extraction.
  const core = await callStructured<z.infer<typeof clinicalCoreSchema>>(
    clinicalCoreSchema,
    docContent,
    maxAttempts,
    onAttempt,
    "clinical extraction",
  );

  // Pass 2 — coding suggestions, over the same document plus pass 1's findings.
  const codingContent: Anthropic.ContentBlockParam[] = [
    ...docContent,
    {
      type: "text",
      text: `A first pass over this same document extracted the following. Use it to ground your coding, but quote the DOCUMENT itself in supporting_text — not this summary.\n\n${findingsDigest(core.parsed)}\n\nNow propose ICD-10-CM codes. Propose a code only where you can quote the document verbatim in support of it. Where documentation is insufficient, propose nothing and rely on the gaps already recorded.`,
    },
  ];
  const coding = await callStructured<z.infer<typeof codingSuggestionsSchema>>(
    codingSuggestionsSchema,
    codingContent,
    maxAttempts,
    onAttempt,
    "coding suggestions",
  );

  const sum = (a: number | null, b: number | null) =>
    a === null && b === null ? null : (a ?? 0) + (b ?? 0);

  return {
    payload: {
      ...core.parsed,
      icd10cm_suggestions: coding.parsed.icd10cm_suggestions,
    } as ClinicalExtraction,
    inputTokens: sum(core.inputTokens, coding.inputTokens),
    outputTokens: sum(core.outputTokens, coding.outputTokens),
    attempts: Math.max(core.attempts, coding.attempts),
  };
}

/* ------------------------------------------------------ persistence */

async function insertSuggestions(
  doc: ChartDocument,
  extractionId: number,
  suggestions: CodeSuggestion[],
): Promise<void> {
  for (const s of suggestions) {
    const match = verifyEvidence(doc, s.supporting_text);
    await aiQuery(
      `insert into ai_suggestions (
         extraction_id, document_id, code, description, supporting_text,
         source_location, confidence, basis, rationale, ambiguity,
         missing_evidence, evidence_verification, verified_location
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        extractionId,
        doc.id,
        s.code,
        s.description,
        s.supporting_text,
        s.source_location,
        s.confidence,
        s.basis,
        s.rationale || null,
        s.ambiguity || null,
        s.missing_evidence || null,
        match.verification,
        match.location,
      ],
    );
  }
}

export interface ExtractionOutcome {
  extraction: ExtractionRecord;
  suggestions: SuggestionRecord[];
  dropped: string[];
  verifiedCount: number;
  unverifiedCount: number;
}

/**
 * Runs AI extraction for a document and stores the result.
 *
 * Succeeding here bills nothing and touches no pre-existing table. A chart only
 * becomes billable when a reviewer approves it in `review.ts`.
 */
export async function runExtraction(
  documentId: string,
  opts: ExtractionOptions = {},
): Promise<ExtractionOutcome> {
  if (!anthropicConfigured()) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set, so ChartLedger cannot run AI extraction. Extraction is refused rather than faked — add the key and retry.",
    );
  }

  const doc = await getDocument(documentId);
  if (!doc) throw new Error(`No intake document found with id ${documentId}.`);

  const approved = await aiOne<{ chart_id: string }>(
    "select chart_id from ai_approvals where document_id = $1",
    [doc.id],
  );
  if (approved) {
    throw new Error(
      `${doc.id} has already been reviewed and approved into the chart ledger as ${approved.chart_id}. Re-extracting an approved chart is refused so the ledger and the extraction cannot disagree.`,
    );
  }

  const started = Date.now();
  const row = await aiOne<ExtractionRecord>(
    `insert into ai_extractions (document_id, status, provider, model, is_fixture, attempts)
     values ($1,'running','anthropic',$2,false,0) returning *`,
    [doc.id, EXTRACTION_MODEL],
  );
  if (!row) throw new Error("Could not open an extraction record.");

  try {
    const run = await callModel(doc, opts.maxAttempts ?? 3, async (n) => {
      await aiQuery("update ai_extractions set attempts = $2 where id = $1", [
        row.id,
        n,
      ]);
    });

    const { suggestions, dropped } = normaliseSuggestions(
      run.payload.icd10cm_suggestions ?? [],
    );
    const payload: ClinicalExtraction = {
      ...run.payload,
      icd10cm_suggestions: suggestions,
    };

    const updated = await aiOne<ExtractionRecord>(
      `update ai_extractions set
         status = 'succeeded', payload = $2::jsonb, input_tokens = $3,
         output_tokens = $4, latency_ms = $5, attempts = $6, error = null
       where id = $1 returning *`,
      [
        row.id,
        JSON.stringify(payload),
        run.inputTokens,
        run.outputTokens,
        Date.now() - started,
        run.attempts,
      ],
    );

    await insertSuggestions(doc, row.id, suggestions);
    const stored = await listSuggestions(row.id);

    return {
      extraction: updated ?? row,
      suggestions: stored,
      dropped,
      verifiedCount: stored.filter((s) => s.evidence_verification === "verified")
        .length,
      unverifiedCount: stored.filter((s) => s.evidence_verification !== "verified")
        .length,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Extraction failed";
    await aiQuery(
      `update ai_extractions set status = 'failed', error = $2, latency_ms = $3
       where id = $1`,
      [row.id, message, Date.now() - started],
    );
    throw new Error(message);
  }
}

/* -------------------------------------------------------------- reads */

export async function listExtractions(
  documentId: string,
): Promise<ExtractionRecord[]> {
  return aiQuery<ExtractionRecord>(
    "select * from ai_extractions where document_id = $1 order by created_at desc",
    [documentId],
  );
}

export async function latestExtraction(
  documentId: string,
): Promise<ExtractionRecord | null> {
  return aiOne<ExtractionRecord>(
    `select * from ai_extractions where document_id = $1
     order by created_at desc limit 1`,
    [documentId],
  );
}

export async function getExtraction(id: number): Promise<ExtractionRecord | null> {
  return aiOne<ExtractionRecord>("select * from ai_extractions where id = $1", [id]);
}

export async function listSuggestions(
  extractionId: number,
): Promise<SuggestionRecord[]> {
  return aiQuery<SuggestionRecord>(
    "select * from ai_suggestions where extraction_id = $1 order by id",
    [extractionId],
  );
}
