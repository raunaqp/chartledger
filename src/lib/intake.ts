import { createHash } from "node:crypto";
import type { QueryResultRow } from "pg";
import { query, one } from "./db";
import type {
  ChartDocument,
  ChartDocumentFormat,
  DocumentSection,
} from "./types";

/**
 * Clinical chart intake: accepts a *synthetic* clinical document, normalises it
 * into addressable sections, and stores it in the `ai_*` tables.
 *
 * Nothing in here writes to `charts`, `audits` or any pre-existing table, and
 * nothing in here talks to Stripe.
 */

/* ------------------------------------------------------------- schema */

const AI_SCHEMA = `
create sequence if not exists ai_document_seq;

create table if not exists ai_documents (
  id            text primary key,
  filename      text not null,
  format        text not null,
  title         text not null,
  byte_size     integer not null,
  page_count    integer,
  section_count integer not null default 0,
  source_label  text not null,
  content       text not null default '',
  sections      jsonb not null default '[]'::jsonb,
  pdf_base64    text,
  sha256        text not null,
  uploaded_at   timestamptz not null default now()
);

create index if not exists ai_documents_uploaded_idx on ai_documents (uploaded_at desc);

create table if not exists ai_extractions (
  id            bigserial primary key,
  document_id   text not null references ai_documents (id),
  status        text not null,
  provider      text not null,
  model         text not null,
  is_fixture    boolean not null default false,
  attempts      integer not null default 0,
  error         text,
  payload       jsonb,
  input_tokens  integer,
  output_tokens integer,
  latency_ms    integer,
  created_at    timestamptz not null default now()
);

create index if not exists ai_extractions_doc_idx on ai_extractions (document_id, created_at desc);

create table if not exists ai_suggestions (
  id                    bigserial primary key,
  extraction_id         bigint not null references ai_extractions (id),
  document_id           text not null references ai_documents (id),
  code                  text not null,
  description           text not null,
  supporting_text       text not null default '',
  source_location       text not null default '',
  confidence            real,
  basis                 text not null,
  rationale             text,
  ambiguity             text,
  missing_evidence      text,
  evidence_verification text not null default 'unverifiable',
  verified_location     text,
  decision              text not null default 'pending',
  final_code            text,
  final_description     text,
  reviewer_comment      text,
  decided_by            text,
  decided_at            timestamptz,
  created_at            timestamptz not null default now()
);

create index if not exists ai_suggestions_extraction_idx on ai_suggestions (extraction_id, id);

create table if not exists ai_reviews (
  id            bigserial primary key,
  document_id   text not null references ai_documents (id),
  extraction_id bigint,
  suggestion_id bigint,
  action        text not null,
  reviewer      text not null,
  comment       text,
  before        jsonb,
  after         jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists ai_reviews_doc_idx on ai_reviews (document_id, created_at);

create table if not exists ai_approvals (
  document_id      text primary key references ai_documents (id),
  extraction_id    bigint not null references ai_extractions (id),
  chart_id         text not null unique,
  outcome          text not null,
  billable_cents   integer not null,
  proposed_outcome text not null,
  reviewer         text not null,
  accepted_count   integer not null default 0,
  rejected_count   integer not null default 0,
  edited_count     integer not null default 0,
  note             text,
  created_at       timestamptz not null default now()
);
`;

const g = globalThis as unknown as { __chartledgerAiSchema?: Promise<void> };

/**
 * Creates the AI intake tables. Deliberately separate from `ensureSchema()` in
 * db.ts so that nothing in the original ledger schema is touched, and so a
 * failure here cannot take down the existing pages.
 */
export function ensureAiSchema(): Promise<void> {
  if (!g.__chartledgerAiSchema) {
    g.__chartledgerAiSchema = query(AI_SCHEMA)
      .then(() => undefined)
      .catch((err) => {
        g.__chartledgerAiSchema = undefined;
        throw err;
      });
  }
  return g.__chartledgerAiSchema;
}

/** `query()` with the AI schema guard in front of it. */
export async function aiQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  await ensureAiSchema();
  return query<T>(text, params);
}

export async function aiOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await aiQuery<T>(text, params);
  return rows[0] ?? null;
}

/* -------------------------------------------------------------- limits */

/** Upload ceiling. The Anthropic request limit is 32 MB; we stay well under. */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/** Refuse documents whose extracted text would dominate the context window. */
export const MAX_DOCUMENT_CHARS = 400_000;

const TEXT_EXTENSIONS = /\.(txt|md|note)$/i;
const XML_EXTENSIONS = /\.(xml|ccda|cda)$/i;

/* ----------------------------------------------------------- parsing */

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) =>
      String.fromCodePoint(parseInt(h, 16)),
    )
    .replace(/&([a-zA-Z]+);/g, (m, name: string) => ENTITIES[name] ?? m);
}

/** Renders a C-CDA narrative block (an XHTML-like subset) as plain text. */
function narrativeToText(xml: string): string {
  const withBreaks = xml
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(td|th)>/gi, " | ")
    .replace(/<\/(tr|paragraph|item|caption|title)>/gi, "\n")
    .replace(/<\/table>/gi, "\n")
    .replace(/<[^>]*>/g, " ");
  return decodeEntities(withBreaks)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").replace(/\s*\|\s*/g, " | ").trim())
    .map((line) => line.replace(/(\s*\|\s*)+$/, ""))
    .filter((line) => line.length > 0)
    .join("\n");
}

function parseCcda(xml: string): { title: string; sections: DocumentSection[] } {
  const docTitle =
    xml.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.trim() ??
    "C-CDA clinical document";

  const sections: DocumentSection[] = [];
  for (const match of xml.matchAll(/<section(?:\s[^>]*)?>([\s\S]*?)<\/section>/g)) {
    const inner = match[1];
    const label =
      inner.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.trim() ||
      inner.match(/<code[^>]*displayName="([^"]*)"/)?.[1]?.trim() ||
      "Untitled section";
    const narrative = inner.match(/<text>([\s\S]*?)<\/text>/)?.[1] ?? "";
    const text = narrativeToText(narrative);
    if (!text) continue;
    sections.push({
      id: `S${sections.length + 1}`,
      label: decodeEntities(label),
      page: null,
      text,
    });
  }
  return { title: decodeEntities(docTitle), sections };
}

/** Splits a plain-text note on ALL-CAPS or `Title:` headings. */
function parsePlainText(
  body: string,
  filename: string,
): { title: string; sections: DocumentSection[] } {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const sections: DocumentSection[] = [];
  let label = "Document body";
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    if (text) {
      sections.push({
        id: `S${sections.length + 1}`,
        label,
        page: null,
        text,
      });
    }
    buffer = [];
  };

  const isHeading = (line: string) => {
    const t = line.trim();
    if (!t || t.length > 80) return false;
    if (/^[A-Z][A-Z0-9 ,/&().'-]{3,}$/.test(t)) return true;
    return /^[A-Z][A-Za-z /&'-]{2,40}:$/.test(t);
  };

  for (const line of lines) {
    if (isHeading(line)) {
      flush();
      label = line.trim().replace(/:$/, "");
    } else {
      buffer.push(line);
    }
  }
  flush();

  const title = lines.find((l) => l.trim().length > 0)?.trim() ?? filename;
  return { title: title.slice(0, 200), sections };
}

export interface ParsedUpload {
  format: ChartDocumentFormat;
  title: string;
  sections: DocumentSection[];
  /** Section-labelled plain text given verbatim to the model. */
  content: string;
  pdfBase64: string | null;
  pageCount: number | null;
}

/** Joins sections into the exact text the model is shown, markers included. */
export function renderDocumentText(sections: DocumentSection[]): string {
  return sections
    .map((s) => `[${s.id}] ${s.label}\n${s.text}`)
    .join("\n\n");
}

export class UploadRejected extends Error {}

/**
 * Validates and normalises an uploaded file. Throws `UploadRejected` with a
 * message meant to be shown to the operator — never a silent fallback.
 */
export function parseUpload(filename: string, bytes: Buffer): ParsedUpload {
  if (bytes.byteLength === 0) {
    throw new UploadRejected("That file is empty.");
  }
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new UploadRejected(
      `That file is ${(bytes.byteLength / 1024 / 1024).toFixed(1)} MB. The limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`,
    );
  }

  const isPdf = bytes.subarray(0, 5).toString("latin1") === "%PDF-";
  if (isPdf) {
    // PDFs are handed to the model as a native document block. ChartLedger does
    // not extract their text locally, so quoted evidence from a PDF cannot be
    // machine-verified against a stored transcript — the UI says so plainly.
    const pageMatches = bytes.toString("latin1").match(/\/Type\s*\/Page[^s]/g);
    return {
      format: "pdf",
      title: filename.replace(/\.pdf$/i, ""),
      sections: [],
      content: "",
      pdfBase64: bytes.toString("base64"),
      pageCount: pageMatches ? pageMatches.length : null,
    };
  }

  if (/\.pdf$/i.test(filename)) {
    throw new UploadRejected(
      "That file is named .pdf but does not start with a PDF header.",
    );
  }

  const body = bytes.toString("utf8");
  if (body.includes("\u0000")) {
    throw new UploadRejected(
      "That file is binary. Upload a C-CDA XML document, a PDF, or a plain-text note.",
    );
  }

  const looksXml = /^\s*<\?xml|^\s*<ClinicalDocument/.test(body);
  if (!looksXml && !TEXT_EXTENSIONS.test(filename)) {
    throw new UploadRejected(
      `Unsupported file type: ${filename}. Upload a C-CDA XML document (.xml), a PDF, or a plain-text note (.txt / .md).`,
    );
  }

  let parsed: { title: string; sections: DocumentSection[] };
  let format: ChartDocumentFormat;

  if (looksXml || XML_EXTENSIONS.test(filename)) {
    if (!/<ClinicalDocument/.test(body)) {
      throw new UploadRejected(
        "That XML file has no <ClinicalDocument> root, so it is not a C-CDA document.",
      );
    }
    parsed = parseCcda(body);
    format = "ccda";
    if (parsed.sections.length === 0) {
      throw new UploadRejected(
        "That C-CDA document has no readable narrative sections, so there is nothing to extract from.",
      );
    }
  } else {
    parsed = parsePlainText(body, filename);
    format = "text";
    if (parsed.sections.length === 0) {
      throw new UploadRejected("That note has no readable text.");
    }
  }

  const content = renderDocumentText(parsed.sections);
  if (content.length > MAX_DOCUMENT_CHARS) {
    throw new UploadRejected(
      `That document holds ${content.length.toLocaleString("en-US")} characters of narrative, over the ${MAX_DOCUMENT_CHARS.toLocaleString("en-US")} character limit. Split it into single encounters before uploading.`,
    );
  }

  return {
    format,
    title: parsed.title,
    sections: parsed.sections,
    content,
    pdfBase64: null,
    pageCount: null,
  };
}

/* -------------------------------------------------------- persistence */

async function nextDocumentId(): Promise<string> {
  const row = await one<{ n: string }>(
    "select nextval('ai_document_seq') as n",
  );
  return `AIDOC-${String(Number(row?.n ?? 1)).padStart(6, "0")}`;
}

export async function storeDocument(
  filename: string,
  bytes: Buffer,
  sourceLabel: string,
): Promise<ChartDocument> {
  await ensureAiSchema();
  const parsed = parseUpload(filename, bytes);
  const id = await nextDocumentId();
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const rows = await aiQuery<ChartDocument>(
    `insert into ai_documents (
       id, filename, format, title, byte_size, page_count, section_count,
       source_label, content, sections, pdf_base64, sha256
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12)
     returning *`,
    [
      id,
      filename,
      parsed.format,
      parsed.title,
      bytes.byteLength,
      parsed.pageCount,
      parsed.sections.length,
      sourceLabel,
      parsed.content,
      JSON.stringify(parsed.sections),
      parsed.pdfBase64,
      sha256,
    ],
  );

  // Deliberately not written to the shared `activity` log: intake keeps its own
  // history in ai_documents / ai_extractions / ai_reviews, so the pre-existing
  // ledger tables stay exactly as they were. Only approval, which really is a
  // ledger event, writes one activity row.
  return rows[0];
}

export async function listDocuments(limit = 50): Promise<ChartDocument[]> {
  return aiQuery<ChartDocument>(
    `select id, filename, format, title, byte_size, page_count, section_count,
            source_label, '' as content, sections, null as pdf_base64, sha256,
            uploaded_at
     from ai_documents order by uploaded_at desc limit $1`,
    [limit],
  );
}

export async function getDocument(id: string): Promise<ChartDocument | null> {
  const rows = await aiQuery<ChartDocument>(
    "select * from ai_documents where upper(id) = upper($1)",
    [id],
  );
  return rows[0] ?? null;
}

export interface DocumentListItem extends ChartDocument {
  extraction_count: number;
  latest_status: string | null;
  approved_chart_id: string | null;
}

export async function listDocumentsWithState(
  limit = 50,
): Promise<DocumentListItem[]> {
  return aiQuery<DocumentListItem>(
    `select d.id, d.filename, d.format, d.title, d.byte_size, d.page_count,
            d.section_count, d.source_label, '' as content, d.sections,
            null as pdf_base64, d.sha256, d.uploaded_at,
            (select count(*)::int from ai_extractions e where e.document_id = d.id)
              as extraction_count,
            (select e.status from ai_extractions e where e.document_id = d.id
             order by e.created_at desc limit 1) as latest_status,
            (select a.chart_id from ai_approvals a where a.document_id = d.id)
              as approved_chart_id
     from ai_documents d
     order by d.uploaded_at desc limit $1`,
    [limit],
  );
}

/* --------------------------------------------- evidence verification */

/** Collapses whitespace and case so a quote can be matched against the text. */
export function normalizeForMatch(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

export interface EvidenceMatch {
  verification: "verified" | "not_found" | "unverifiable";
  location: string | null;
}

/**
 * Checks a quoted passage against the stored document, independently of
 * whatever location the model claimed. This is the traceability guarantee:
 * a quote the document does not contain is reported, never quietly accepted.
 */
export function verifyEvidence(
  doc: Pick<ChartDocument, "format" | "sections">,
  quote: string,
): EvidenceMatch {
  if (doc.format === "pdf") {
    return { verification: "unverifiable", location: null };
  }
  const needle = normalizeForMatch(quote);
  if (needle.length < 8) {
    return { verification: "not_found", location: null };
  }
  for (const section of doc.sections ?? []) {
    if (normalizeForMatch(section.text).includes(needle)) {
      return {
        verification: "verified",
        location: `[${section.id}] ${section.label}`,
      };
    }
  }
  return { verification: "not_found", location: null };
}
