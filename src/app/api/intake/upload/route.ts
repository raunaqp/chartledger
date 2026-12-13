import { MAX_UPLOAD_BYTES, UploadRejected, storeDocument } from "@/lib/intake";
import { intakeGateResponse } from "@/lib/intake-guard";
import { ok, fail } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Ingests one synthetic clinical chart. Parsing and validation happen here;
 * no model is called and nothing is billed by an upload.
 */
export async function POST(req: Request) {
  const gate = intakeGateResponse();
  if (gate) return gate;

  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return fail(
        new Error("Send the chart as multipart/form-data with a `file` field."),
        415,
      );
    }

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return fail(new Error("No file was attached."), 400);
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return fail(
        new Error(
          `That file is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`,
        ),
        413,
      );
    }

    const sourceLabel =
      String(form.get("source") ?? "").trim() ||
      "Synthetic chart — source not stated by the uploader";

    const bytes = Buffer.from(await file.arrayBuffer());
    const doc = await storeDocument(file.name || "chart", bytes, sourceLabel);

    return ok({
      document: {
        id: doc.id,
        filename: doc.filename,
        format: doc.format,
        title: doc.title,
        byte_size: doc.byte_size,
        section_count: doc.section_count,
        page_count: doc.page_count,
        sha256: doc.sha256,
      },
      message: `${doc.id} ingested — ${doc.format.toUpperCase()}, ${doc.section_count} addressable section(s). Nothing has been extracted or billed yet.`,
    });
  } catch (err) {
    if (err instanceof UploadRejected) return fail(err, 400);
    return fail(err, 500);
  }
}
