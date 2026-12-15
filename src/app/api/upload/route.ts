import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { put } from "@vercel/blob";
import { randomUUID } from "crypto";

const ALLOWED_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // .docx
  "text/plain",
  "text/markdown",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/webp",
  "image/svg+xml",
];

const MAX_SIZE = 15 * 1024 * 1024; // 15 MB
const MAX_TEXT_PER_DOC = 25_000;

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "Keine Datei" }, { status: 400 });
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: "Dateityp nicht erlaubt. Erlaubt: PDF, DOCX, TXT, Markdown, PNG, JPG, GIF, WebP, SVG" },
        { status: 400 }
      );
    }

    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: "Datei zu groß. Maximum: 15 MB" },
        { status: 400 }
      );
    }

    // Generate unique path
    const ext = file.name.split(".").pop() || "bin";
    const blobPath = `documents/${agencyId}/${randomUUID()}.${ext}`;

    // Upload to Vercel Blob Storage
    const blob = await put(blobPath, file, {
      access: "public",
      contentType: file.type,
    });

    // Extract text for brain integration — supports PDF / DOCX / TXT / Markdown
    let extractedText: string | undefined;
    try {
      if (file.type === "application/pdf") {
        const { PDFParse } = await import("pdf-parse");
        const buffer = Buffer.from(await file.arrayBuffer());
        const parser = new PDFParse(new Uint8Array(buffer));
        const result = await parser.getText();
        if (result.text?.trim()) {
          extractedText = result.text.trim().substring(0, MAX_TEXT_PER_DOC);
        }
      } else if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
        const mammoth = await import("mammoth");
        const buffer = Buffer.from(await file.arrayBuffer());
        const result = await mammoth.extractRawText({ buffer });
        if (result?.value?.trim()) {
          extractedText = result.value.trim().substring(0, MAX_TEXT_PER_DOC);
        }
      } else if (file.type.startsWith("text/")) {
        const text = await file.text();
        if (text.trim()) extractedText = text.trim().substring(0, MAX_TEXT_PER_DOC);
      }
    } catch (err) {
      console.error("Text extraction error:", err instanceof Error ? err.message : "Unknown error");
      // Non-critical: file is still uploaded, just without text extraction
    }

    return NextResponse.json({
      name: file.name,
      url: blob.url,
      mimeType: file.type,
      size: file.size,
      ...(extractedText && { extractedText }),
    });
  } catch (error) {
    console.error("Upload error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Hochladen" },
      { status: 500 }
    );
  }
}
