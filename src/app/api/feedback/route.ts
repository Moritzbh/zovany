import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const VALID_CATEGORIES = ["bug", "improvement", "feature_request", "praise", "other"];

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { id: true, agencyId: true },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const body = await req.json();
  const { category, title, body: feedbackBody, page, rating } = body;

  if (!category || !VALID_CATEGORIES.includes(category)) {
    return NextResponse.json({ error: "Invalid category" }, { status: 400 });
  }

  if (!title || typeof title !== "string" || title.trim().length < 3) {
    return NextResponse.json({ error: "Title required (min 3 chars)" }, { status: 400 });
  }

  if (!feedbackBody || typeof feedbackBody !== "string" || feedbackBody.trim().length < 5) {
    return NextResponse.json({ error: "Description required (min 5 chars)" }, { status: 400 });
  }

  if (rating !== undefined && rating !== null && (typeof rating !== "number" || rating < 1 || rating > 5)) {
    return NextResponse.json({ error: "Rating must be 1-5" }, { status: 400 });
  }

  const feedback = await prisma.userFeedback.create({
    data: {
      userId: user.id,
      agencyId: user.agencyId,
      category: category.trim(),
      title: title.trim(),
      body: feedbackBody.trim(),
      page: page ? String(page).trim() : null,
      rating: rating ?? null,
    },
  });

  return NextResponse.json({ id: feedback.id, success: true });
}
