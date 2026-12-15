import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { BASE_URL } from "@/lib/email";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token");

  if (!token) {
    return NextResponse.redirect(`${BASE_URL}/login?verified=error`);
  }

  const user = await prisma.user.findFirst({
    where: { verificationToken: token },
  });

  if (!user) {
    return NextResponse.redirect(`${BASE_URL}/login?verified=error`);
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerified: true,
      verificationToken: null,
    },
  });

  return NextResponse.redirect(`${BASE_URL}/login?verified=true`);
}
