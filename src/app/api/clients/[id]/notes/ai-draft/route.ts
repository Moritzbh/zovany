import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getGeminiClientForAgency,
  buildClientContext,
  trackedGeminiGenerateText,
} from "@/lib/gemini";
import { NOTE_TEMPLATES } from "@/config/note-templates";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { id: clientId } = await params;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
  });
  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  const { context, templateKey } = await req.json();

  if (!context || !templateKey) {
    return NextResponse.json(
      { error: "context und templateKey erforderlich" },
      { status: 400 }
    );
  }

  const template = NOTE_TEMPLATES.find(
    (t) => t.key === templateKey && t.context === context
  );
  if (!template) {
    return NextResponse.json(
      { error: "Vorlage nicht gefunden" },
      { status: 404 }
    );
  }

  try {
    const gemini = await getGeminiClientForAgency(agencyId);
    const clientContext = await buildClientContext(clientId);

    const systemPrompt = `Du bist ein erfahrener Social-Media-Stratege, der für eine Marketing-Agentur arbeitet.
Deine Aufgabe ist es, eine professionelle Notiz für den Endkunden zu verfassen.

Die Notiz soll:
- Klar, präzise und verständlich für einen Nicht-Marketer sein
- Den Kunden über wichtige Entscheidungen, Ergebnisse oder Empfehlungen informieren
- Professionell, aber freundlich und persönlich klingen
- In deutscher Sprache verfasst sein
- Auf den bereitgestellten Client-Kontext basieren und konkrete Daten referenzieren
- Zwischen 100-300 Wörter lang sein

Kundenkontext:
${clientContext}`;

    const userPrompt = `Erstelle eine Notiz zum Thema: "${template.label}"

${template.prompt}

Schreibe die Notiz direkt — ohne Anrede, ohne "Betreff:", ohne Formatierung wie **fett** oder Aufzählungszeichen. Einfach fließender, professioneller Text.`;

    const draft = await trackedGeminiGenerateText(
      gemini,
      systemPrompt,
      userPrompt,
      { clientId, operationType: "note_draft" }
    );

    return NextResponse.json({ draft });
  } catch (error) {
    console.error(
      "AI draft error:",
      error instanceof Error ? error.message : "Unknown"
    );
    return NextResponse.json(
      { error: "Fehler beim Erstellen des Entwurfs" },
      { status: 500 }
    );
  }
}
