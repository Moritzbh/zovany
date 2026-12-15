import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/lib/admin-auth";

export async function GET() {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  // Group submissions by formSource with counts
  const sourceCounts = await prisma.formSubmission.groupBy({
    by: ["formSource"],
    _count: true,
    orderBy: { _count: { formSource: "desc" } },
  });

  // Get recent entries per source
  const sources = sourceCounts.map((s) => s.formSource);

  const recentBySource = await Promise.all(
    sources.map(async (source) => {
      const entries = await prisma.formSubmission.findMany({
        where: { formSource: source },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          contact: {
            select: { id: true, email: true, firstName: true, lastName: true },
          },
        },
      });
      return { source, entries };
    })
  );

  const recentMap = new Map(recentBySource.map((r) => [r.source, r.entries]));

  return NextResponse.json({
    formSources: sourceCounts.map((s) => ({
      formSource: s.formSource,
      count: s._count,
      recentEntries: (recentMap.get(s.formSource) ?? []).map((e) => ({
        id: e.id,
        email: e.email,
        name: e.name,
        data: e.data,
        contactId: e.contact?.id ?? null,
        contactName: e.contact
          ? `${e.contact.firstName ?? ""} ${e.contact.lastName ?? ""}`.trim()
          : null,
        createdAt: e.createdAt,
      })),
    })),
  });
}
