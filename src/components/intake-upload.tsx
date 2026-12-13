"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Upload } from "lucide-react";
import { Button, ResultNote, type ActionResult } from "@/components/actions";

const DEFAULT_SOURCE =
  "Synthea™ synthetic patient record (Apache-2.0, © The MITRE Corporation)";

/** Uploads one synthetic clinical chart. Validation errors are shown verbatim. */
export function IntakeUpload() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [filename, setFilename] = useState<string | null>(null);
  const [source, setSource] = useState(DEFAULT_SOURCE);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [, startTransition] = useTransition();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const file = inputRef.current?.files?.[0];
    if (!file) {
      setResult({ ok: false, message: "Choose a chart file first." });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("source", source.trim() || DEFAULT_SOURCE);
      const res = await fetch("/api/intake/upload", { method: "POST", body: form });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok || data.ok !== true) {
        setResult({
          ok: false,
          message: String(data.error ?? `Upload failed (${res.status})`),
        });
      } else {
        setResult({ ok: true, message: String(data.message ?? "Uploaded.") });
        if (inputRef.current) inputRef.current.value = "";
        setFilename(null);
        startTransition(() => router.refresh());
      }
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : "Network error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 px-5 py-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
            Chart file
          </span>
          <input
            ref={inputRef}
            type="file"
            accept=".xml,.ccda,.cda,.pdf,.txt,.md,application/pdf,text/xml,text/plain"
            onChange={(e) => setFilename(e.target.files?.[0]?.name ?? null)}
            className="mt-1.5 block w-full cursor-pointer rounded-lg border border-navy-200 bg-white px-3 py-2 text-[13px] text-navy-700 file:mr-3 file:rounded-md file:border-0 file:bg-navy-50 file:px-2.5 file:py-1 file:text-[12px] file:font-semibold file:text-navy-700"
          />
          <span className="mt-1 block text-[11px] text-navy-400">
            C-CDA XML, PDF, or a plain-text note. Maximum 8 MB.
          </span>
        </label>

        <label className="block">
          <span className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
            Synthetic source attribution
          </span>
          <input
            type="text"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className="mt-1.5 block w-full rounded-lg border border-navy-200 bg-white px-3 py-2 text-[13px] text-navy-800"
          />
          <span className="mt-1 block text-[11px] text-navy-400">
            Recorded against the document and shown on every review screen.
          </span>
        </label>
      </div>

      {filename ? (
        <p className="mono text-[11px] text-navy-500">Selected: {filename}</p>
      ) : null}

      <div className="flex flex-col items-start gap-2">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Upload className="size-3.5" />
          )}
          {busy ? "Ingesting…" : "Ingest synthetic chart"}
        </Button>
        {result ? <ResultNote result={result} /> : null}
      </div>
    </form>
  );
}
