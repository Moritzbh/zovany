interface PortalInvitationOptions {
  agencyName: string;
  agencyLogo?: string | null;
  primaryColor?: string;
  portalUrl: string;
  clientName: string;
}

export function portalInvitationEmail(options: PortalInvitationOptions): {
  subject: string;
  html: string;
} {
  const {
    agencyName,
    agencyLogo,
    primaryColor = "#6366F1",
    portalUrl,
    clientName,
  } = options;

  const logoHtml = agencyLogo
    ? `<img src="${agencyLogo}" alt="${agencyName}" style="max-height:80px;max-width:280px;margin-bottom:24px;" />`
    : `<h2 style="margin:0 0 24px;font-size:24px;color:${primaryColor};font-weight:700;">${agencyName}</h2>`;

  return {
    subject: `${agencyName} — Dein Portal-Zugang`,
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
            <td style="padding:40px 40px 20px;" align="center">
              ${logoHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:0 40px 24px;">
              <h1 style="margin:0 0 8px;font-size:22px;color:#18181b;text-align:center;">
                Dein Zugang ist bereit
              </h1>
              <p style="margin:0 0 24px;font-size:15px;color:#52525b;line-height:1.6;text-align:center;">
                ${agencyName} hat ein Portal f&uuml;r <strong>${clientName}</strong> eingerichtet.
                Dort kannst du Inhalte freigeben, Feedback geben und den Fortschritt verfolgen.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 40px 32px;" align="center">
              <a href="${portalUrl}" style="display:inline-block;padding:14px 32px;background-color:${primaryColor};color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:8px;">
                Portal &ouml;ffnen
              </a>
            </td>
          </tr>
          <tr>
            <td style="padding:0 40px 24px;">
              <p style="margin:0;font-size:13px;color:#a1a1aa;text-align:center;line-height:1.5;">
                Beim ersten Besuch wirst du gebeten, ein Passwort zu erstellen.
                Danach kannst du dich jederzeit mit deiner E-Mail und deinem Passwort anmelden.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 40px 24px;">
              <div style="border-top:1px solid #e4e4e7;padding-top:16px;">
                <p style="margin:0;font-size:12px;color:#a1a1aa;text-align:center;word-break:break-all;">
                  ${portalUrl}
                </p>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:12px 40px 24px;border-top:1px solid #e4e4e7;">
              <p style="margin:0;font-size:11px;color:#d4d4d8;text-align:center;">
                Diese E-Mail wurde im Auftrag von ${agencyName} versendet.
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
