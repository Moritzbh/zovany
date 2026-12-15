import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  askBrain,
  getConversations,
  getAllConversations,
  getConversationMessages,
  deleteConversation,
  type BrainChatMode,
} from "@/services/brain-chat";
import { handleAIError } from "@/lib/ai-error-handler";

const VALID_MODES: BrainChatMode[] = ["general", "strategy", "creative", "performance", "report", "insights"];

/**
 * POST /api/brain/chat — Send a message to the Brain Chat
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { clientId, message, mode = "general", conversationId, includePerformanceData, includeStrategyData, includeProductData } = body;

    if (!clientId || !message) {
      return NextResponse.json({ error: "clientId und message sind erforderlich" }, { status: 400 });
    }

    if (!VALID_MODES.includes(mode)) {
      return NextResponse.json({ error: `Ungültiger Mode. Erlaubt: ${VALID_MODES.join(", ")}` }, { status: 400 });
    }

    const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

    // Verify client belongs to agency
    const client = await prisma.client.findFirst({
      where: { id: clientId, agencyId },
      select: { id: true },
    });
    if (!client) {
      return NextResponse.json({ error: "Client nicht gefunden" }, { status: 404 });
    }

    const result = await askBrain({
      clientId,
      userId: session.user.id!,
      agencyId,
      mode: mode as BrainChatMode,
      message,
      conversationId,
      includePerformanceData,
      includeStrategyData,
      includeProductData,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleAIError(error, "Brain-Chat");
  }
}

/**
 * GET /api/brain/chat — List conversations or get messages
 * ?clientId=xxx — List conversations for client
 * ?conversationId=xxx — Get messages for conversation
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");
  const conversationId = searchParams.get("conversationId");

  try {
    if (conversationId) {
      const messages = await getConversationMessages(conversationId, session.user.id!);
      return NextResponse.json({ messages });
    }

    if (clientId) {
      const conversations = await getConversations(clientId, session.user.id!);
      return NextResponse.json({ conversations });
    }

    // No clientId → return all conversations across all clients
    const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
    const conversations = await getAllConversations(session.user.id!, agencyId);
    return NextResponse.json({ conversations });
  } catch (error) {
    return handleAIError(error, "Brain-Chat");
  }
}

/**
 * DELETE /api/brain/chat — Delete a conversation
 * ?conversationId=xxx
 */
export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const conversationId = searchParams.get("conversationId");

  if (!conversationId) {
    return NextResponse.json({ error: "conversationId erforderlich" }, { status: 400 });
  }

  try {
    await deleteConversation(conversationId, session.user.id!);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleAIError(error, "Brain-Chat");
  }
}
