/**
 * FREIGABE eines Creatives: die Logik der Route `POST /api/creatives/[id]/approve`, damit Einzel- und Sammelfreigabe
 * (Whiteboard) dasselbe tun.
 *
 * - Agentur und Kundenportal an (`CLIENT_PORTAL_ENABLED`): nur intern freigegeben, `pending_client`, der Kunde gibt im
 *   Portal endgültig frei.
 * - Sonst (Kunde im Portal, oder Agentur bei ausgeschaltetem Portal): endgültig `approved`. Hat das Creative kein
 *   `scheduledDate` oder liegt es in der Vergangenheit, wird die Execution Queue angestoßen (ohne auf sie zu warten).
 *
 * Was die Queue daraus macht: `processExecutionQueue` prüft den Schreibzugriff mit Quelle `BRAIN_AUTONOMOUS` und Aktion
 * `AD_CREATE`. Das verbietet `META_SAFETY_FLAGS.ALLOW_AUTONOMOUS_DEPLOY` (fest aus), deshalb lädt die Freigabe heute nichts
 * zu Meta hoch; das Creative bleibt `approved` (siehe `freigabeLaedtHoch` im Whiteboard).
 */
import type { GeneratedCreative } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { processExecutionQueue } from "@/services/execution-queue";
import { logAgencyActivity } from "@/lib/agency-activity";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

export interface Freigebender {
  /** true: angemeldete Agentur; false: Kunde über das Portal */
  isAgency: boolean;
  authorName: string;
  portalToken: string | null;
}

export interface FreigabeSchritt {
  approvalStatus: "pending_client" | "approved";
  clientId: string | null;
  /** true, wenn die Execution Queue für dieses Creative angestoßen werden soll (endgültig frei, Termin erreicht) */
  hochladen: boolean;
}

type UploadAnstoss = (clientId: string) => Promise<unknown>;
const echterAnstoss: UploadAnstoss = (clientId) => processExecutionQueue(clientId);
let uploadAnstoss: UploadAnstoss = echterAnstoss;

/** Nur für Tests: fängt den Anstoß der Execution Queue ab (null stellt den echten wieder her). */
export function __setUploadAnstoss(f: UploadAnstoss | null): void {
  uploadAnstoss = f ?? echterAnstoss;
}

/** Stößt die Execution Queue an, ohne auf sie zu warten (wie bisher in der Freigabe-Route). */
export function stosseUploadAn(clientId: string): void {
  uploadAnstoss(clientId).catch((err) => {
    console.error("[Auto-Deploy] Execution queue failed after approval:", err);
  });
}

async function clientIdVon(creative: Pick<GeneratedCreative, "clientId" | "batchId">): Promise<string | null> {
  if (creative.clientId) return creative.clientId;
  if (!creative.batchId) return null;
  return (await prisma.creativeBatch.findUnique({ where: { id: creative.batchId }, select: { clientId: true } }))?.clientId ?? null;
}

/**
 * Gibt ein Creative frei. `uploadAnstossen: true` stößt die Queue sofort an (Einzelfreigabe); die Sammelfreigabe setzt
 * false und stößt am Ende einmal an, wenn mindestens ein Schritt `hochladen` meldet.
 */
export async function gibCreativeFrei(
  creative: Pick<GeneratedCreative, "id" | "clientId" | "batchId" | "scheduledDate">,
  wer: Freigebender,
  opt: { uploadAnstossen: boolean },
): Promise<FreigabeSchritt> {
  const id = creative.id;

  if (wer.isAgency && CLIENT_PORTAL_ENABLED) {
    // Interne Freigabe der Agentur: wartet danach auf die Freigabe des Kunden im Portal
    await prisma.generatedCreative.update({
      where: { id },
      data: {
        approvalStatus: "pending_client",
        lifecycleStatus: "awaiting_client_approval",
        approvalRequestedAt: new Date(),
        approvalRequestedBy: wer.authorName,
      },
    });

    await prisma.creativeComment.create({
      data: {
        creativeId: id,
        authorName: wer.authorName,
        authorType: "agency",
        content: "Intern freigegeben — wartet auf Kundenfreigabe.",
        portalToken: null,
      },
    });

    let clientId: string | null = null;
    // Agentur benachrichtigen: das Creative wartet jetzt auf den Kunden
    try {
      clientId = await clientIdVon(creative);
      if (clientId) {
        const client = await prisma.client.findUnique({ where: { id: clientId }, select: { agencyId: true, name: true } });
        if (client) {
          const { notifyCreativeUpdate } = await import("@/services/notification-service");
          await notifyCreativeUpdate({
            agencyId: client.agencyId,
            clientId,
            clientName: client.name,
            event: "generated", // intern freigegeben, wartet auf Kunde → wie "zur Prüfung"
            count: 1,
          });
        }
      }
    } catch {
      // Non-blocking
    }

    return { approvalStatus: "pending_client", clientId, hochladen: false };
  }

  // Endgültige Freigabe: vom Endkunden, oder von der Agentur bei ausgeschaltetem Portal
  // Hat das Creative schon einen Termin, ist es damit bereit für den automatischen Upload
  const uploadStatus = creative.scheduledDate ? "scheduled" : null;
  await prisma.generatedCreative.update({
    where: { id },
    data: {
      approvalStatus: "approved",
      lifecycleStatus: "approved",
      status: "APPROVED",
      approvalRespondedAt: new Date(),
      approvedAt: new Date(),
      approvedBy: wer.authorName,
      ...(uploadStatus ? { uploadStatus } : {}),
    },
  });

  await prisma.creativeComment.create({
    data: {
      creativeId: id,
      authorName: wer.authorName,
      authorType: wer.isAgency ? "agency" : "client",
      content: wer.isAgency ? "Creative freigegeben." : "Creative vom Kunden freigegeben.",
      portalToken: wer.portalToken || null,
    },
  });

  // Auto-Deploy: ohne Termin oder mit erreichtem Termin die Execution Queue anstoßen (legt bei Meta PAUSED an, wenn sie darf)
  const clientId = await clientIdVon(creative);
  const hochladen = !!clientId && (!creative.scheduledDate || creative.scheduledDate <= new Date());
  if (hochladen && clientId && opt.uploadAnstossen) stosseUploadAn(clientId);

  // Agentur benachrichtigen, wenn der Endkunde freigegeben hat
  try {
    if (clientId && !wer.isAgency) {
      const clientRec = await prisma.client.findUnique({ where: { id: clientId }, select: { agencyId: true, name: true } });
      if (clientRec) {
        const { notifyCreativeUpdate } = await import("@/services/notification-service");
        await notifyCreativeUpdate({
          agencyId: clientRec.agencyId,
          clientId,
          clientName: clientRec.name,
          event: "approved",
          count: 1,
        });
      }
    }
  } catch {
    // Non-blocking
  }

  if (clientId) {
    const clientRec = await prisma.client.findUnique({ where: { id: clientId }, select: { agencyId: true } });
    if (clientRec) {
      void logAgencyActivity({
        agencyId: clientRec.agencyId,
        clientId,
        type: "CREATIVE_APPROVE",
        surface: "approval",
        metadata: { creativeId: id, by: wer.authorName, source: wer.portalToken ? "portal" : "agency" },
      });
    }
  }

  return { approvalStatus: "approved", clientId, hochladen };
}
