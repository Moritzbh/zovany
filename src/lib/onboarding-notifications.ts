import { sendEmail } from "./email";

const ADMIN_NOTIFY_EMAIL =
  process.env.ONBOARDING_ADMIN_EMAIL || "hello@example.com";

const NOTIFY_ENABLED =
  process.env.ONBOARDING_NOTIFICATIONS_ENABLED !== "false";

type NotifyEvent =
  | { type: "aha"; userEmail: string; agencyName: string; plan: string; clientName: string }
  | { type: "post-aha-survey"; userEmail: string; agencyName: string; plan: string; rating: number; comment?: string }
  | { type: "tour-skip"; userEmail: string; agencyName: string; plan: string; tourId: string; surface: string }
  | { type: "checklist-skip"; userEmail: string; agencyName: string; plan: string; itemId: string }
  | { type: "day-seven-survey"; userEmail: string; agencyName: string; plan: string; rating: number; comment?: string };

function row(label: string, value: string) {
  return `<tr><td style="padding:6px 12px;color:#71717a;font-size:13px;">${label}</td><td style="padding:6px 12px;color:#18181b;font-size:13px;font-weight:500;">${value}</td></tr>`;
}

function buildHtml(title: string, accent: string, rows: Array<[string, string]>, body?: string) {
  const tableRows = rows.map(([k, v]) => row(k, v)).join("");
  return `<!DOCTYPE html><html lang="de"><body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;">
  <tr><td align="center">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e4e4e7;">
      <tr><td style="padding:20px 24px;background:${accent};color:#fff;">
        <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.85;">Zovany · Onboarding-Signal</div>
        <div style="font-size:18px;font-weight:600;margin-top:4px;">${title}</div>
      </td></tr>
      <tr><td style="padding:8px 12px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${tableRows}</table>
        ${body ? `<div style="padding:14px 12px 4px;color:#3f3f46;font-size:14px;line-height:1.55;border-top:1px solid #f4f4f5;margin-top:8px;">${body}</div>` : ""}
      </td></tr>
    </table>
    <p style="margin:16px 0 0;font-size:11px;color:#a1a1aa;">Auto-Notification · admin: ${ADMIN_NOTIFY_EMAIL}</p>
  </td></tr>
</table>
</body></html>`;
}

export async function notifyOnboardingEvent(event: NotifyEvent): Promise<void> {
  if (!NOTIFY_ENABLED) return;
  if (!process.env.RESEND_API_KEY) return;

  try {
    let subject = "";
    let html = "";

    switch (event.type) {
      case "aha": {
        subject = `🎉 Aha-Moment — ${event.agencyName} (${event.plan})`;
        html = buildHtml(
          "Erstes Creative wurde generiert",
          "#22c55e",
          [
            ["Agentur", event.agencyName],
            ["User", event.userEmail],
            ["Plan", event.plan],
            ["Erster Kunde", event.clientName],
          ],
          "Der User hat zum ersten Mal ein Creative generiert. Activation-Event ausgelöst.",
        );
        break;
      }
      case "post-aha-survey": {
        subject = `📝 Post-Aha-Feedback ${event.rating}/5 — ${event.agencyName}`;
        html = buildHtml(
          `Bewertung ${event.rating}/5 nach erstem Creative`,
          event.rating >= 4 ? "#22c55e" : event.rating >= 3 ? "#f59e0b" : "#ef4444",
          [
            ["Agentur", event.agencyName],
            ["User", event.userEmail],
            ["Plan", event.plan],
            ["Rating", `${event.rating} / 5`],
          ],
          event.comment ? `<strong style="color:#18181b;">Kommentar:</strong><br/>${escapeHtml(event.comment)}` : undefined,
        );
        break;
      }
      case "tour-skip": {
        subject = `⏭️ Tour übersprungen — ${event.tourId}`;
        html = buildHtml(
          "Tour wurde übersprungen",
          "#71717a",
          [
            ["Agentur", event.agencyName],
            ["User", event.userEmail],
            ["Plan", event.plan],
            ["Tour-ID", event.tourId],
            ["Surface", event.surface],
          ],
        );
        break;
      }
      case "checklist-skip": {
        subject = `📋 Checklist-Item übersprungen — ${event.itemId}`;
        html = buildHtml(
          "Checklist-Item übersprungen",
          "#71717a",
          [
            ["Agentur", event.agencyName],
            ["User", event.userEmail],
            ["Plan", event.plan],
            ["Item", event.itemId],
          ],
        );
        break;
      }
      case "day-seven-survey": {
        subject = `📆 Day-7-Feedback ${event.rating}/5 — ${event.agencyName}`;
        html = buildHtml(
          `Day-7-Bewertung ${event.rating}/5`,
          event.rating >= 4 ? "#22c55e" : event.rating >= 3 ? "#f59e0b" : "#ef4444",
          [
            ["Agentur", event.agencyName],
            ["User", event.userEmail],
            ["Plan", event.plan],
            ["Rating", `${event.rating} / 5`],
          ],
          event.comment ? `<strong style="color:#18181b;">Kommentar:</strong><br/>${escapeHtml(event.comment)}` : undefined,
        );
        break;
      }
    }

    await sendEmail({ to: ADMIN_NOTIFY_EMAIL, subject, html, fromName: "Zovany Onboarding" });
  } catch (err) {
    // Notification must never block the user-facing request. Log and swallow.
    console.error("[onboarding-notifications] failed", err);
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
