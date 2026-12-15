import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { snapshotLesen } from "@/services/creative-snapshot-service";
import { GeteilteAnsicht } from "@/components/features/creatives/geteilte-ansicht";

export const dynamic = "force-dynamic";

// Geteilte Links nie in Suchmaschinen, nie im Referrer an fremde Seiten weitergeben
export const metadata: Metadata = { title: "Geteilte Creatives · Zovany", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Öffentlich: eingefrorener Stand der Seite „Creatives“ mit Kommentaren. Kein Login, nur wer den Link hat. */
export default async function GeteiltPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await snapshotLesen(token);
  if (!s) notFound();
  return <GeteilteAnsicht token={token} snapshot={JSON.parse(JSON.stringify(s))} />;
}
