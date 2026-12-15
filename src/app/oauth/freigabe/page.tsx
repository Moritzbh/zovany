/**
 * CLAUDE-CONNECTOR · Freigabe. Claude schickt den Nutzer hierher; nach dem Zovany-Login erlaubt er den Zugriff auf die
 * Creative-Matrix seiner Agentur. Die Entscheidung geht per fetch an /api/oauth/freigabe (kein Formular, siehe knoepfe.tsx).
 */
import Image from "next/image";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pruefeFreigabe } from "@/lib/oauth-freigabe";
import { FreigabeKnoepfe } from "./knoepfe";
import type { ExtendedSession } from "@/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Claude mit Zovany verbinden", robots: { index: false } };

export default async function FreigabeSeite({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const roh = await searchParams;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(roh)) if (typeof v === "string") p.set(k, v);

  const pr = await pruefeFreigabe(p);
  if (!pr.ok) {
    if (pr.zurueck) redirect(pr.zurueck);
    return (
      <Rahmen>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Verbindung nicht möglich</h1>
        <p className="mt-2 text-sm text-slate-600">{pr.meldung}</p>
      </Rahmen>
    );
  }

  const session = await auth();
  if (!session?.user) redirect(`/login?callbackUrl=${encodeURIComponent(`/oauth/freigabe?${p.toString()}`)}`);
  const user = (session as ExtendedSession).user;
  const agentur = await prisma.agency.findUnique({ where: { id: user.agencyId }, select: { name: true, _count: { select: { clients: true } } } });
  const { anfrage } = pr;

  return (
    <Rahmen>
      <h1 className="text-xl font-semibold tracking-tight text-slate-900">{anfrage.clientName} mit Zovany verbinden</h1>
      <p className="mt-2 text-sm text-slate-600">
        Angemeldet als {user.name || user.email}, Agentur {agentur?.name ?? "unbekannt"} ({agentur?._count.clients ?? 0} Kunden).
      </p>
      <div className="mt-5 space-y-2 text-sm text-slate-700">
        <p className="font-medium text-slate-900">Claude darf danach:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>die Creative-Matrix aller Kunden dieser Agentur lesen, mit Anzeigentext, Ziel-URL und Bild</li>
          <li>Zellen ausfüllen, Anzeigen aus dem Konto übernehmen und Spalten ergänzen</li>
        </ul>
        <p className="pt-1 text-slate-600">
          Nicht möglich: Kampagnen in Meta ändern, Geld ausgeben, andere Bereiche von Zovany. Die Verbindung kannst du jederzeit in der Matrix unter „Mit Claude verbinden“ trennen.
        </p>
      </div>
      <FreigabeKnoepfe anfrage={p.toString()} />
    </Rahmen>
  );
}

function Rahmen({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-[480px] rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <Image src="/orange.png" alt="Zovany" width={240} height={183} className="mb-6 h-10 w-auto" />
        {children}
      </div>
    </main>
  );
}
