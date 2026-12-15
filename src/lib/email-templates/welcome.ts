export function welcomeEmail(unsubscribeUrl: string): { subject: string; html: string } {
  return {
    subject: 'Willkommen bei Zovany!',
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
              <h1 style="margin:0 0 8px;font-size:24px;color:#18181b;">Willkommen!</h1>
              <p style="margin:0 0 24px;font-size:16px;color:#52525b;line-height:1.6;">
                Deine E-Mail-Adresse wurde erfolgreich bestätigt. Du bist jetzt für unseren Newsletter angemeldet und erhältst ab sofort die neuesten Updates und Insights rund um Social Media Advertising.
              </p>
              <p style="margin:0 0 24px;font-size:16px;color:#52525b;line-height:1.6;">
                Wir freuen uns, dich an Bord zu haben!
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 40px;border-top:1px solid #e4e4e7;">
              <p style="margin:0;font-size:12px;color:#a1a1aa;text-align:center;">
                &copy; ${new Date().getFullYear()} Zovany. Alle Rechte vorbehalten.<br/>
                <a href="${unsubscribeUrl}" style="color:#a1a1aa;text-decoration:underline;">Abmelden</a>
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
