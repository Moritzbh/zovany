/**
 * POST /api/clients/[id]/documents
 *   Multi-upload extra context docs (PDF / DOCX / TXT / images).
 *   Extracts text INLINE — does NOT keep the original file.
 *   Appends to Client.documents JSON, triggers compression pipeline async.
 *
 * GET /api/clients/[id]/documents
 *   List currently uploaded documents (name, mimeType, size, hasText).
 *
 * DELETE /api/clients/[id]/documents?name=...
 *   Remove a single document by name.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { runDocumentCompressionPipeline } from "@/services/document-compression-pipeline";
import { logAgencyActivity } from "@/lib/agency-activity";

export const maxDuration = 60;

const MAX_SIZE = 15 * 1024 * 1024; // 15 MB per file
const MAX_TEXT_PER_DOC = 25_000; // chars — compression-pipeline downstream further reduces

const TEXT_EXTRACTABLE_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // .docx
  "text/plain",
  "text/markdown",
  "application/rtf",
  "text/rtf",
];

interface StoredDoc {
  name: string;
  mimeType: string;
  size: number;
  extractedText?: string;
  uploadedAt: string;
}

async function extractText(file: File): Promise<string | null> {
  const mime = file.type;

  // Plain text / markdown / rtf
  if (mime.startsWith("text/")) {
    const text = await file.text();
    return text.slice(0, MAX_TEXT_PER_DOC);
  }

  // PDF
  if (mime === "application/pdf") {
    try {
      const { PDFParse } = await import("pdf-parse");
      const buffer = Buffer.from(await file.arrayBuffer());
      const parser = new PDFParse(new Uint8Array(buffer));
      const result = await parser.getText();
      const text = result?.text?.trim();
      return text ? text.slice(0, MAX_TEXT_PER_DOC) : null;
    } catch (err) {
      console.warn("[documents] PDF extract failed:", err);
      return null;
    }
  }

  // DOCX
  if (mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    try {
      const mammoth = await import("mammoth");
      const buffer = Buffer.from(await file.arrayBuffer());
      const result = await mammoth.extractRawText({ buffer });
      const text = result?.value?.trim();
      return text ? text.slice(0, MAX_TEXT_PER_DOC) : null;
    } catch (err) {
      console.warn("[documents] DOCX extract failed:", err);
      return null;
    }
  }

  return null;
}

function parseDocs(json: string | null): StoredDoc[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as StoredDoc[]) : [];
  } catch {
    return [];
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const userId = (session.user as unknown as { id: string }).id;
  const { id: clientId } = await params;

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true, documents: true },
  });
  if (!client) return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });

  const formData = await req.formData();
  const files = formData.getAll("files").filter((v): v is File => v instanceof File);
  if (files.length === 0) {
    return NextResponse.json({ error: "Keine Dateien" }, { status: 400 });
  }

  const existing = parseDocs(client.documents);
  const accepted: StoredDoc[] = [];
  const skipped: { name: string; reason: string }[] = [];

  for (const file of files) {
    if (file.size > MAX_SIZE) {
      skipped.push({ name: file.name, reason: "zu groß (>15 MB)" });
      continue;
    }

    let extractedText: string | undefined;
    if (TEXT_EXTRACTABLE_TYPES.includes(file.type)) {
      const text = await extractText(file);
      if (text) extractedText = text;
    } else {
      // Unsupported type → still record metadata but no text
      skipped.push({ name: file.name, reason: `Format ${file.type} nicht text-extrahierbar` });
      continue;
    }

    accepted.push({
      name: file.name,
      mimeType: file.type,
      size: file.size,
      extractedText,
      uploadedAt: new Date().toISOString(),
    });
  }

  if (accepted.length === 0) {
    return NextResponse.json(
      { error: "Keine Datei verarbeitbar", skipped },
      { status: 400 },
    );
  }

  // Merge: replace existing docs with same name, otherwise append
  const merged: StoredDoc[] = [
    ...existing.filter((d) => !accepted.some((a) => a.name === d.name)),
    ...accepted,
  ];

  await prisma.client.update({
    where: { id: clientId },
    data: {
      documents: JSON.stringify(merged),
      // Reset compressedData so the pipeline re-runs with new docs
      compressedData: null,
      documentProcessedAt: null,
    },
  });

  void logAgencyActivity({
    agencyId,
    userId,
    clientId,
    type: "FEATURE_USE",
    surface: "documents",
    metadata: {
      action: "DOCUMENT_UPLOAD",
      added: accepted.length,
      totalNow: merged.length,
      names: accepted.map((d) => d.name).slice(0, 5),
    },
  });

  // Trigger compression in the background — does not block response
  void runDocumentCompressionPipeline(clientId, agencyId, { force: true }).catch((err) => {
    console.warn("[documents] compression pipeline failed (non-fatal):", err);
  });

  return NextResponse.json({
    ok: true,
    added: accepted.length,
    skipped,
    documents: merged.map((d) => ({
      name: d.name,
      mimeType: d.mimeType,
      size: d.size,
      hasText: Boolean(d.extractedText),
      uploadedAt: d.uploadedAt,
    })),
  });
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const { id: clientId } = await params;

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { documents: true },
  });
  if (!client) return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });

  const docs = parseDocs(client.documents);
  return NextResponse.json({
    documents: docs.map((d) => ({
      name: d.name,
      mimeType: d.mimeType,
      size: d.size,
      hasText: Boolean(d.extractedText),
      uploadedAt: d.uploadedAt,
    })),
  });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const { id: clientId } = await params;
  const url = new URL(req.url);
  const name = url.searchParams.get("name");
  if (!name) return NextResponse.json({ error: "name parameter fehlt" }, { status: 400 });

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { documents: true },
  });
  if (!client) return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });

  const remaining = parseDocs(client.documents).filter((d) => d.name !== name);

  await prisma.client.update({
    where: { id: clientId },
    data: {
      documents: JSON.stringify(remaining),
      compressedData: null,
      documentProcessedAt: null,
    },
  });

  // Re-compress with remaining docs (if any) so the brain reflects deletion
  if (remaining.length > 0) {
    void runDocumentCompressionPipeline(clientId, agencyId, { force: true }).catch(() => {});
  }

  return NextResponse.json({ ok: true, remaining: remaining.length });
}
