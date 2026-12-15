import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getLoopStatus, getCreativePerformanceSummaries, runLoopIteration, createDraftFromSuggestion } from "@/services/closed-loop";

/**
 * GET /api/creatives/loop?clientId=xxx
 * Returns loop status + creative performance summaries
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");

  if (!clientId) {
    return NextResponse.json({ error: "clientId required" }, { status: 400 });
  }

  try {
    const [loopStatus, performanceSummaries] = await Promise.all([
      getLoopStatus(clientId),
      getCreativePerformanceSummaries(clientId),
    ]);

    return NextResponse.json({ loopStatus, performanceSummaries });
  } catch (error) {
    console.error("[Loop API] Error:", error);
    return NextResponse.json(
      { error: "Fehler beim Laden des Loop-Status" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/creatives/loop
 * Actions: run_iteration, create_draft_from_suggestion
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { action, clientId } = body;

    if (!clientId) {
      return NextResponse.json({ error: "clientId required" }, { status: 400 });
    }

    if (action === "run_iteration") {
      const iterations = await runLoopIteration(clientId);
      return NextResponse.json({ iterations });
    }

    if (action === "create_draft") {
      const { suggestion } = body;
      if (!suggestion) {
        return NextResponse.json({ error: "suggestion required" }, { status: 400 });
      }
      const userId = (session.user as { id?: string }).id || "unknown";
      const creativeId = await createDraftFromSuggestion(clientId, suggestion, userId);
      return NextResponse.json({ creativeId });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    console.error("[Loop API] Error:", error);
    return NextResponse.json(
      { error: "Fehler bei Loop-Aktion" },
      { status: 500 }
    );
  }
}
