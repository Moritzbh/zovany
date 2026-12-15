import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { listAgencyCredentials } from "@/lib/ai-credentials";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  if (!agencyId) {
    return NextResponse.json({ error: "Keine Agency im Token" }, { status: 400 });
  }
  const credentials = await listAgencyCredentials(agencyId);
  return NextResponse.json({ credentials });
}
