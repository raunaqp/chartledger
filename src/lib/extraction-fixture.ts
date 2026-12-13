import { aiOne, aiQuery, getDocument, verifyEvidence } from "./intake";
import { normaliseSuggestions } from "./extraction";
import type {
  ChartDocument,
  ClinicalExtraction,
  CodeSuggestion,
  DocumentSection,
  EvidenceRef,
  ExtractionRecord,
  SuggestionRecord,
} from "./types";

/**
 * ====================== DEVELOPMENT FIXTURE — NOT AI OUTPUT ======================
 *
 * Everything in this file is constructed by ChartLedger from the uploaded
 * document by string matching. No model is called and no model has ever seen
 * this output. It exists so the review interface can be built and exercised
 * while `ANTHROPIC_API_KEY` is unset.
 *
 * A fixture extraction is written with `is_fixture = true`, is labelled as a
 * fixture everywhere it appears in the UI, and is refused by
 * `approveOutcome()` — a fixture can never become a billable chart.
 *
 * ================================================================================
 */

export const FIXTURE_MODEL_LABEL = "fixture — no model call";

const FIXTURE_PREFIX = "FIXTURE (constructed by ChartLedger, not model output):";

/** A tiny lookup used only so the fixture can show an evidence-linked code. */
const FIXTURE_CODE_MAP: { match: RegExp; code: string; description: string }[] = [
  {
    match: /streptococcal sore throat/i,
    code: "J02.0",
    description: "Streptococcal pharyngitis",
  },
  { match: /\bsinusitis\b/i, code: "J01.90", description: "Acute sinusitis, unspecified" },
  {
    match: /\bhypertension\b/i,
    code: "I10",
    description: "Essential (primary) hypertension",
  },
  {
    match: /\bdiabetes\b/i,
    code: "E11.9",
    description: "Type 2 diabetes mellitus without complications",
  },
  { match: /\basthma\b/i, code: "J45.909", description: "Unspecified asthma, uncomplicated" },
];

interface Hit {
  section: DocumentSection;
  line: string;
}

function lines(sections: DocumentSection[]): Hit[] {
  const out: Hit[] = [];
  for (const section of sections) {
    for (const line of section.text.split("\n")) {
      const t = line.trim();
      if (t.length >= 12) out.push({ section, line: t });
    }
  }
  return out;
}

function evidence(hit: Hit): EvidenceRef {
  return { quote: hit.line, location: `[${hit.section.id}] ${hit.section.label}` };
}

function sectionNamed(
  sections: DocumentSection[],
  pattern: RegExp,
): DocumentSection | undefined {
  return sections.find((s) => pattern.test(s.label));
}

/** Builds a labelled fixture extraction from the document's own text. */
export function buildFixtureExtraction(doc: ChartDocument): ClinicalExtraction {
  const sections = doc.sections ?? [];
  const all = lines(sections);

  const disorders = all
    .filter((h) => /\(disorder\)|\(finding\)|\(situation\)/i.test(h.line))
    .slice(0, 6);
  const medSection = sectionNamed(sections, /medication/i);
  const medLines = medSection
    ? lines([medSection]).filter((h) => /\d{4}-\d{2}-\d{2}|mg|tablet/i.test(h.line)).slice(0, 4)
    : [];
  const labSection = sectionNamed(sections, /diagnostic|result|lab/i);
  const labLines = labSection ? lines([labSection]).slice(0, 4) : [];
  const encounterSection = sectionNamed(sections, /encounter/i);
  const encounterLines = encounterSection ? lines([encounterSection]).slice(0, 3) : [];

  const suggestions: CodeSuggestion[] = [];
  for (const hit of disorders) {
    const mapped = FIXTURE_CODE_MAP.find((m) => m.match.test(hit.line));
    if (!mapped) continue;
    if (suggestions.some((s) => s.code === mapped.code)) continue;
    suggestions.push({
      code: mapped.code,
      description: mapped.description,
      supporting_text: hit.line,
      source_location: `[${hit.section.id}] ${hit.section.label}`,
      confidence: 0.82,
      basis: "documented",
      rationale: `${FIXTURE_PREFIX} the problem list names this condition, so the fixture proposes the matching ICD-10-CM code.`,
      ambiguity: "",
      missing_evidence:
        "Encounter-level linkage is not documented, so this code cannot yet be tied to one date of service.",
    });
  }

  if (suggestions.length === 0 && disorders[0]) {
    suggestions.push({
      code: "R69",
      description: "Illness, unspecified",
      supporting_text: disorders[0].line,
      source_location: `[${disorders[0].section.id}] ${disorders[0].section.label}`,
      confidence: 0.25,
      basis: "inferred",
      rationale: `${FIXTURE_PREFIX} no mapped condition was found in this document, so the fixture emits a deliberately low-confidence placeholder to exercise the reject path.`,
      ambiguity: "The fixture could not map this problem to a specific ICD-10-CM code.",
      missing_evidence:
        "A stated assessment or diagnosis for the encounter being coded.",
    });
  }

  const gaps: ClinicalExtraction["documentation_gaps"] = [
    {
      category: "history",
      description:
        "The document carries no history of present illness: no onset, duration, severity or associated symptoms are recorded.",
      why_it_matters:
        "Without an HPI the encounter cannot support an evaluation-and-management level, and acuity modifiers cannot be assigned.",
      blocks_coding: true,
    },
    {
      category: "examination",
      description: "No physical examination findings are documented.",
      why_it_matters:
        "Examination findings are required to corroborate a diagnosis coded from the problem list.",
      blocks_coding: true,
    },
    {
      category: "payer",
      description: "No payer or coverage information appears in the document.",
      why_it_matters:
        "Payer-specific coding and medical-necessity rules cannot be applied.",
      blocks_coding: false,
    },
  ];
  if (!encounterSection) {
    gaps.push({
      category: "encounter",
      description: "No encounter section was found in this document.",
      why_it_matters: "The date of service cannot be established.",
      blocks_coding: true,
    });
  }

  return {
    encounter: {
      encounter_date: "",
      encounter_type: encounterSection
        ? "Longitudinal patient summary covering multiple encounters"
        : "",
      setting: "",
      provider: "",
      specialty: "",
      payer: "",
      chief_complaint: "",
      evidence: encounterLines.map(evidence),
    },
    history_of_present_illness: { narrative: "", evidence: [] },
    relevant_medical_history: disorders.slice(1, 4).map((hit) => ({
      name: hit.line.split("|")[2]?.trim() || hit.line.slice(0, 80),
      detail: "",
      status: "",
      basis: "documented" as const,
      evidence: [evidence(hit)],
    })),
    diagnoses_and_symptoms: disorders.slice(0, 3).map((hit) => ({
      name: hit.line.split("|")[2]?.trim() || hit.line.slice(0, 80),
      detail: "",
      status: "",
      basis: "documented" as const,
      evidence: [evidence(hit)],
    })),
    procedures: [],
    medications: medLines.map((hit) => ({
      name: hit.line.split("|")[2]?.trim() || hit.line.slice(0, 80),
      dose: "",
      route: "",
      frequency: "",
      status: "",
      basis: "documented" as const,
      evidence: [evidence(hit)],
    })),
    laboratory_findings: labLines.map((hit) => ({
      test: hit.line.split("|")[2]?.trim() || hit.line.slice(0, 80),
      value: "",
      unit: "",
      reference_range: "",
      abnormal_flag: "",
      collected_at: "",
      basis: "documented" as const,
      evidence: [evidence(hit)],
    })),
    documentation_gaps: gaps,
    ambiguities: [
      {
        description:
          "The document is a longitudinal summary, so it is not clear which encounter is being coded.",
        conflicting_statements: encounterLines.map((h) => h.line),
        resolution_needed:
          "Confirm the date of service with the provider before any code is released.",
      },
    ],
    icd10cm_suggestions: suggestions,
    coder_notes: `${FIXTURE_PREFIX} this extraction was assembled by string matching inside extraction-fixture.ts. No Claude model produced it. It cannot be approved into the chart ledger.`,
  };
}

export interface FixtureOutcome {
  extraction: ExtractionRecord;
  suggestions: SuggestionRecord[];
}

/** Writes a labelled fixture extraction. Never presented as AI output. */
export async function loadFixtureExtraction(
  documentId: string,
): Promise<FixtureOutcome> {
  const doc = await getDocument(documentId);
  if (!doc) throw new Error(`No intake document found with id ${documentId}.`);
  if (doc.format === "pdf") {
    throw new Error(
      "The development fixture is built from locally parsed section text, which ChartLedger does not hold for PDFs. Upload a C-CDA or text chart to use the fixture.",
    );
  }

  const approved = await aiOne<{ chart_id: string }>(
    "select chart_id from ai_approvals where document_id = $1",
    [doc.id],
  );
  if (approved) {
    throw new Error(
      `${doc.id} is already approved into the ledger as ${approved.chart_id}.`,
    );
  }

  const built = buildFixtureExtraction(doc);
  const { suggestions } = normaliseSuggestions(built.icd10cm_suggestions);
  const payload: ClinicalExtraction = { ...built, icd10cm_suggestions: suggestions };

  const row = await aiOne<ExtractionRecord>(
    `insert into ai_extractions (
       document_id, status, provider, model, is_fixture, attempts, payload, latency_ms
     ) values ($1,'succeeded','fixture',$2,true,0,$3::jsonb,0) returning *`,
    [doc.id, FIXTURE_MODEL_LABEL, JSON.stringify(payload)],
  );
  if (!row) throw new Error("Could not write the fixture extraction.");

  for (const s of suggestions) {
    const match = verifyEvidence(doc, s.supporting_text);
    await aiQuery(
      `insert into ai_suggestions (
         extraction_id, document_id, code, description, supporting_text,
         source_location, confidence, basis, rationale, ambiguity,
         missing_evidence, evidence_verification, verified_location
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        row.id,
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

  const stored = await aiQuery<SuggestionRecord>(
    "select * from ai_suggestions where extraction_id = $1 order by id",
    [row.id],
  );

  return { extraction: row, suggestions: stored };
}
