import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { aktuellerNutzer, einladungsHash } from "@/lib/brand-zugriff";
import { Annehmen } from "./annehmen";

/**
 * Einladung zu einer Brand. Ohne Anmeldung: anmelden oder Konto anlegen (kommt danach hierher zurück). Angemeldet: ein
 * Knopf zum Annehmen (keine Änderung beim bloßen Aufrufen der Seite).
 */
export const dynamic = "force-dynamic";

export default async function FreigabeSeite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const gueltig = /^[a-f0-9]{64}$/.test(token);
  const e = gueltig
    ? await prisma.brandEinladung.findUnique({ where: { tokenHash: einladungsHash(token) }, select: { email: true, rolle: true, status: true, expiresAt: true, client: { select: { name: true, agency: { select: { name: true } } } } } })
    : null;
  const user = await aktuellerNutzer();
  const zurueck = `/freigabe/${token}`;

  let inhalt: React.ReactNode;
  if (!e || e.status === "zurueckgezogen") inhalt = <p className="text-slate-700">Diese Einladung gibt es nicht mehr. Bitte die Person, die dich eingeladen hat, um eine neue.</p>;
  else if (e.status === "angenommen") inhalt = <p className="text-slate-700">Diese Einladung ist schon angenommen. Die Brand findest du oben links im Brand-Wechsler.</p>;
  else if (e.expiresAt < new Date()) inhalt = <p className="text-slate-700">Die Einladung ist abgelaufen. Bitte die Person, die dich eingeladen hat, um eine neue.</p>;
  else {
    const kopf = (
      <>
        <h1 className="text-xl font-semibold text-slate-900">{e.client.name} ist für dich freigegeben</h1>
        <p className="mt-2 text-slate-700">
          {e.client.agency?.name ?? "Eine Agentur"} gibt dir Zugriff auf {e.client.name}, {e.rolle === "ansehen" ? "zum Ansehen" : "zum Ansehen und Bearbeiten"}. Die Einladung gilt für <strong>{e.email}</strong>.
        </p>
      </>
    );
    if (!user)
      inhalt = (
        <>
          {kopf}
          <p className="mt-4 text-sm text-slate-600">Melde dich mit dieser E-Mail-Adresse an. Wenn du noch kein Zovany-Konto hast, lege eins an, danach geht es hier weiter.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={`/login?callbackUrl=${encodeURIComponent(zurueck)}`} className="inline-flex h-10 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800">
              Anmelden
            </Link>
            <Link href={`/register?email=${encodeURIComponent(e.email)}&callbackUrl=${encodeURIComponent(zurueck)}`} className="inline-flex h-10 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-900 hover:bg-slate-50">
              Konto anlegen
            </Link>
          </div>
        </>
      );
    else if ((user.email ?? "").toLowerCase() !== e.email.toLowerCase())
      inhalt = (
        <>
          {kopf}
          <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Du bist als {user.email} angemeldet. Melde dich ab und mit {e.email} an, um die Einladung anzunehmen.
          </p>
        </>
      );
    else
      inhalt = (
        <>
          {kopf}
          <Annehmen token={token} />
        </>
      );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4">
      <div className="w-full max-w-md">{inhalt}</div>
    </main>
  );
}
