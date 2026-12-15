interface DateChangeNotificationOptions {
  agencyName: string;
  agencyLogo?: string | null;
  primaryColor?: string;
  clientName: string;
  creativeHeadline: string;
  oldDate: string;
  newDate: string;
  platform: string;
  portalUrl: string;
}

export function dateChangeNotificationEmail(
  options: DateChangeNotificationOptions
): {
  subject: string;
  html: string;
} {
  const {
    agencyName,
    agencyLogo,
    primaryColor = "#6366F1",
    creativeHeadline,
    oldDate,
    newDate,
    platform,
    portalUrl,
  } = options;

  const logoHtml = agencyLogo
    ? `<img src="${agencyLogo}" alt="${agencyName}" style="max-height:80px;max-width:280px;margin-bottom:24px;" />`
    : `<h2 style="margin:0 0 24px;font-size:24px;color:${primaryColor};font-weight:700;">${agencyName}</h2>`;

  return {
    subject: `${agencyName} — Terminänderung für dein Creative`,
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
                Termin&auml;nderung
              </h1>
              <p style="margin:0 0 24px;font-size:15px;color:#52525b;line-height:1.6;text-align:center;">
                Ein bereits freigegebenes Creative wurde auf ein neues Datum verschoben.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 40px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f5;border-radius:8px;">
                <tr>
                  <td style="padding:20px 24px;">
                    <p style="margin:0 0 12px;font-size:14px;color:#71717a;">Creative</p>
                    <p style="margin:0 0 16px;font-size:16px;color:#18181b;font-weight:600;">${creativeHeadline}</p>
                    <p style="margin:0 0 12px;font-size:14px;color:#71717a;">Plattform</p>
                    <p style="margin:0 0 16px;font-size:15px;color:#18181b;">${platform}</p>
                    <p style="margin:0 0 12px;font-size:14px;color:#71717a;">Datum</p>
                    <p style="margin:0;font-size:15px;line-height:1.6;">
                      <span style="color:#a1a1aa;text-decoration:line-through;">${oldDate}</span>
                      <span style="color:#a1a1aa;margin:0 8px;">&rarr;</span>
                      <span style="color:${primaryColor};font-weight:700;">${newDate}</span>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:0 40px 32px;" align="center">
              <a href="${portalUrl}" style="display:inline-block;padding:14px 32px;background-color:${primaryColor};color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:8px;">
                Im Portal ansehen
              </a>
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
