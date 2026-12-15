const ADMIN_EMAIL = "info@example.invalid";

const TYPE_LABELS: Record<string, string> = {
  AUSKUNFT: "Auskunft (Art. 15 DSGVO)",
  BERICHTIGUNG: "Berichtigung (Art. 16 DSGVO)",
  LOESCHUNG: "Löschung (Art. 17 DSGVO)",
  EINSCHRAENKUNG: "Einschränkung (Art. 18 DSGVO)",
  DATENEXPORT: "Datenexport (Art. 20 DSGVO)",
  WIDERSPRUCH: "Widerspruch (Art. 21 DSGVO)",
};

function emailLayout(content: string) {
  return `
<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f5;padding:40px 20px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:40px 40px 20px;">
              ${content}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 40px;border-top:1px solid #e4e4e7;">
              <p style="margin:0;font-size:12px;color:#a1a1aa;text-align:center;">
                &copy; ${new Date().getFullYear()} Zovany. Alle Rechte vorbehalten.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

/**
 * Confirmation email sent to the requester when they submit a GDPR request.
 */
export function gdprConfirmationEmail(params: {
  type: string;
  requestId: string;
  dueDate: string;
}): { subject: string; html: string } {
  const typeLabel = TYPE_LABELS[params.type] || params.type;
  const dueDateFormatted = new Date(params.dueDate).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  return {
    subject: `Ihre DSGVO-Anfrage wurde eingereicht — ${typeLabel}`,
    html: emailLayout(`
      <h1 style="margin:0 0 8px;font-size:24px;color:#18181b;">Ihre Anfrage wurde eingereicht</h1>
      <p style="margin:0 0 20px;font-size:16px;color:#52525b;line-height:1.6;">
        Wir haben Ihre DSGVO-Anfrage erhalten und werden diese bearbeiten.
      </p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;background-color:#f4f4f5;border-radius:8px;">
        <tr>
          <td style="padding:16px 20px;">
            <p style="margin:0 0 8px;font-size:13px;color:#71717a;">Art der Anfrage</p>
            <p style="margin:0 0 16px;font-size:15px;font-weight:600;color:#18181b;">${typeLabel}</p>
            <p style="margin:0 0 8px;font-size:13px;color:#71717a;">Anfrage-ID</p>
            <p style="margin:0 0 16px;font-size:14px;color:#18181b;font-family:monospace;">${params.requestId}</p>
            <p style="margin:0 0 8px;font-size:13px;color:#71717a;">Bearbeitungsfrist</p>
            <p style="margin:0;font-size:14px;color:#18181b;">${dueDateFormatted}</p>
          </td>
        </tr>
      </table>
      <p style="margin:0 0 8px;font-size:14px;color:#52525b;line-height:1.6;">
        Gemäß Art. 12 Abs. 3 DSGVO werden wir Ihre Anfrage innerhalb von 30 Tagen bearbeiten.
        Zur Verifizierung Ihrer Identität kann eine Rückfrage erforderlich sein.
      </p>
      <p style="margin:0;font-size:13px;color:#a1a1aa;">
        Bei Rückfragen wenden Sie sich an <a href="mailto:${ADMIN_EMAIL}" style="color:#6366f1;">${ADMIN_EMAIL}</a>.
      </p>
    `),
  };
}

/**
 * Notification email sent to the admin when a new GDPR request is received.
 */
export function gdprAdminNotificationEmail(params: {
  type: string;
  requestId: string;
  requesterEmail: string;
  requesterName: string | null;
  description: string | null;
  dueDate: string;
}): { subject: string; html: string } {
  const typeLabel = TYPE_LABELS[params.type] || params.type;
  const dueDateFormatted = new Date(params.dueDate).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  return {
    subject: `Neue DSGVO-Anfrage: ${typeLabel} von ${params.requesterEmail}`,
    html: emailLayout(`
      <h1 style="margin:0 0 8px;font-size:24px;color:#18181b;">Neue DSGVO-Anfrage</h1>
      <p style="margin:0 0 20px;font-size:16px;color:#52525b;line-height:1.6;">
        Eine neue Betroffenenrechte-Anfrage ist eingegangen und muss bearbeitet werden.
      </p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;background-color:#fef3c7;border-radius:8px;border:1px solid #fde68a;">
        <tr>
          <td style="padding:16px 20px;">
            <p style="margin:0 0 8px;font-size:13px;color:#92400e;">Art der Anfrage</p>
            <p style="margin:0 0 16px;font-size:15px;font-weight:600;color:#78350f;">${typeLabel}</p>
            <p style="margin:0 0 8px;font-size:13px;color:#92400e;">Anfragender</p>
            <p style="margin:0 0 16px;font-size:14px;color:#78350f;">${params.requesterName ? `${params.requesterName} (${params.requesterEmail})` : params.requesterEmail}</p>
            ${params.description ? `
            <p style="margin:0 0 8px;font-size:13px;color:#92400e;">Beschreibung</p>
            <p style="margin:0 0 16px;font-size:14px;color:#78350f;">${params.description}</p>
            ` : ""}
            <p style="margin:0 0 8px;font-size:13px;color:#92400e;">Frist</p>
            <p style="margin:0;font-size:14px;font-weight:600;color:#dc2626;">${dueDateFormatted}</p>
          </td>
        </tr>
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
        <tr>
          <td style="background-color:#18181b;border-radius:8px;">
            <a href="${process.env.NEXTAUTH_URL || "http://127.0.0.1:3194"}/admin/gdpr-requests" target="_blank" style="display:inline-block;padding:14px 32px;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none;">
              Im Dashboard öffnen
            </a>
          </td>
        </tr>
      </table>
      <p style="margin:0;font-size:13px;color:#a1a1aa;">
        Anfrage-ID: ${params.requestId}
      </p>
    `),
  };
}

/**
 * Response email sent to the requester when their request is completed or rejected.
 */
export function gdprResponseEmail(params: {
  type: string;
  status: "ERLEDIGT" | "ABGELEHNT";
  responseText: string | null;
}): { subject: string; html: string } {
  const typeLabel = TYPE_LABELS[params.type] || params.type;
  const isCompleted = params.status === "ERLEDIGT";

  return {
    subject: isCompleted
      ? `Ihre DSGVO-Anfrage wurde bearbeitet — ${typeLabel}`
      : `Ihre DSGVO-Anfrage — ${typeLabel}`,
    html: emailLayout(`
      <h1 style="margin:0 0 8px;font-size:24px;color:#18181b;">
        ${isCompleted ? "Ihre Anfrage wurde bearbeitet" : "Zu Ihrer Anfrage"}
      </h1>
      <p style="margin:0 0 20px;font-size:16px;color:#52525b;line-height:1.6;">
        ${isCompleted
          ? `Wir haben Ihre DSGVO-Anfrage vom Typ <strong>${typeLabel}</strong> bearbeitet.`
          : `Wir haben Ihre DSGVO-Anfrage vom Typ <strong>${typeLabel}</strong> geprüft.`
        }
      </p>
      ${params.responseText ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;background-color:${isCompleted ? "#f0fdf4" : "#fef2f2"};border-radius:8px;border:1px solid ${isCompleted ? "#bbf7d0" : "#fecaca"};">
        <tr>
          <td style="padding:16px 20px;">
            <p style="margin:0 0 8px;font-size:13px;font-weight:600;color:${isCompleted ? "#166534" : "#991b1b"};">
              ${isCompleted ? "Ergebnis" : "Hinweis"}
            </p>
            <p style="margin:0;font-size:14px;color:${isCompleted ? "#15803d" : "#dc2626"};line-height:1.6;">
              ${params.responseText}
            </p>
          </td>
        </tr>
      </table>
      ` : ""}
      <p style="margin:0 0 8px;font-size:14px;color:#52525b;line-height:1.6;">
        Bei Rückfragen wenden Sie sich bitte an:{" "}
        <a href="mailto:${ADMIN_EMAIL}" style="color:#6366f1;">${ADMIN_EMAIL}</a>
      </p>
      <p style="margin:0;font-size:13px;color:#a1a1aa;">
        Sie haben das Recht, sich bei einer Aufsichtsbehörde zu beschweren
        (Die Landesbeauftragte für den Datenschutz Niedersachsen, www.lfd.niedersachsen.de).
      </p>
    `),
  };
}
