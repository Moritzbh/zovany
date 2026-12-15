import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getNanoBananaClientForAgency, generateImage } from "@/lib/nanobanana";
import { handleAIError } from "@/lib/ai-error-handler";
import { checkBalance, ESTIMATED_COSTS } from "@/lib/balance-guard";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const prompt = formData.get("prompt") as string;

    if (!prompt) {
      return NextResponse.json(
        { error: "Prompt ist erforderlich" },
        { status: 400 }
      );
    }

    const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
    await checkBalance(agencyId, ESTIMATED_COSTS.nanobanana);

    const nanoBanana = await getNanoBananaClientForAgency(agencyId);
    const result = await generateImage(nanoBanana, prompt);

    return NextResponse.json({ image: result.imageUrl });
  } catch (error) {
    return handleAIError(error, "Bildbearbeitung");
  }
}
