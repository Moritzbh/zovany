interface TeamInvitationOptions {
  agencyName: string;
  inviterName: string;
  inviteUrl: string;
}

export function teamInvitationEmail(options: TeamInvitationOptions): {
  subject: string;
  html: string;
} {
  const { agencyName, inviterName, inviteUrl } = options;

  return {
    subject: `${inviterName} hat dich zu ${agencyName} eingeladen — Zovany`,
    html: `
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
              <h1 style="margin:0 0 8px;font-size:24px;color:#18181b;">Du wurdest eingeladen!</h1>
              <p style="margin:0 0 24px;font-size:16px;color:#52525b;line-height:1.6;">
                <strong>${inviterName}</strong> hat dich als Teammitglied zu <strong>${agencyName}</strong> auf Zovany eingeladen.
              </p>
              <p style="margin:0 0 24px;font-size:15px;color:#52525b;line-height:1.6;">
                Erstelle dein Konto, um sofort loszulegen — alle Tools und Kunden der Agentur stehen dir zur Verfügung.
              </p>
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
                <tr>
                  <td style="background-color:#f97316;border-radius:8px;">
                    <a href="${inviteUrl}" target="_blank" style="display:inline-block;padding:14px 32px;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none;">
                      Einladung annehmen
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px;font-size:14px;color:#71717a;line-height:1.5;">
                Falls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:
              </p>
              <p style="margin:0 0 24px;font-size:13px;color:#a1a1aa;word-break:break-all;">
                ${inviteUrl}
              </p>
              <p style="margin:0;font-size:13px;color:#a1a1aa;">
                Diese Einladung ist 7 Tage gültig. Wenn du nicht erwartet hast, eingeladen zu werden, kannst du diese E-Mail ignorieren.
              </p>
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
    `.trim(),
  };
}
