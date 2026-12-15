export function campaignEmail(params: { content: string; unsubscribeUrl: string; firstName?: string | null }): string {
  return `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Zovany</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f9fafb; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color: #f9fafb;">
    <tr>
      <td align="center" style="padding: 40px 20px;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="600" style="max-width: 600px; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="padding: 32px 40px 24px; text-align: center; border-bottom: 1px solid #f3f4f6;">
              <h1 style="margin: 0; font-size: 24px; font-weight: 700; color: #F97316;">Zovany</h1>
            </td>
          </tr>
          <!-- Content -->
          <tr>
            <td style="padding: 40px;">
              ${params.firstName ? `<p style="margin: 0 0 16px; font-size: 16px; line-height: 1.6; color: #4b5563;">Hallo ${params.firstName},</p>` : ''}
              <div style="font-size: 16px; line-height: 1.6; color: #374151;">
                ${params.content}
              </div>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding: 24px 40px; background-color: #f9fafb; border-top: 1px solid #f3f4f6;">
              <p style="margin: 0 0 12px; font-size: 12px; line-height: 1.5; color: #9ca3af; text-align: center;">
                Max Mustermann &middot; Musterstraße 1 &middot; 12345 Musterstadt
              </p>
              <p style="margin: 0 0 12px; font-size: 12px; line-height: 1.5; color: #9ca3af; text-align: center;">
                Du erhältst diese E-Mail, weil du dich bei Zovany angemeldet hast.
              </p>
              <p style="margin: 0 0 12px; font-size: 12px; line-height: 1.5; color: #9ca3af; text-align: center;">
                <a href="${params.unsubscribeUrl}" style="color: #9ca3af; text-decoration: underline;">Abmelden</a>
              </p>
              <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #9ca3af; text-align: center;">
                &copy; ${new Date().getFullYear()} Zovany. Alle Rechte vorbehalten.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
