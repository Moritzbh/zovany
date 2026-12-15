/** E-Mail: jemand hat dir eine Brand in Zovany freigegeben (mit Link zum Annehmen oder direkt zum Öffnen) */
export function brandFreigabeEmail(o: { brandName: string; agenturName: string; vonName: string; rolle: "bearbeiten" | "ansehen"; url: string }): { subject: string; html: string } {
  const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
  const recht = o.rolle === "ansehen" ? "ansehen" : "ansehen und bearbeiten";
  // Name und Brand kommen vom Absender: im Betreff gekürzt und ohne Zeilenumbrüche
  const kurz = (t: string, n: number) => t.replace(/[\r\n]+/g, " ").slice(0, n);
  return {
    subject: `Einladung zu ${kurz(o.brandName, 60)} in Zovany`,
    html: `<!DOCTYPE html>
<html lang="de"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f5;padding:40px 20px;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:12px;overflow:hidden;"><tr><td style="padding:40px;">
<h1 style="margin:0 0 12px;font-size:22px;color:#18181b;">${esc(kurz(o.brandName, 80))} ist für dich freigegeben</h1>
<p style="margin:0 0 20px;font-size:16px;color:#52525b;line-height:1.6;"><strong>${esc(kurz(o.vonName, 80))}</strong> von ${esc(kurz(o.agenturName, 80))} hat dir Zugriff auf <strong>${esc(o.brandName)}</strong> gegeben. Du kannst die Brand ${recht}: Kampagnen-Board, Tagesreport, Creatives und alles Weitere.</p>
<p style="margin:0 0 24px;font-size:15px;color:#52525b;line-height:1.6;">Melde dich mit dieser E-Mail-Adresse an (oder lege ein kostenloses Konto an) und nimm die Einladung an. Danach steht die Brand oben links in deinem Brand-Wechsler.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;"><tr><td style="background-color:#18181b;border-radius:8px;">
<a href="${o.url}" target="_blank" style="display:inline-block;padding:14px 28px;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none;">Einladung ansehen</a></td></tr></table>
<p style="margin:0 0 6px;font-size:13px;color:#71717a;">Falls der Knopf nicht geht, diesen Link öffnen:</p>
<p style="margin:0 0 20px;font-size:13px;color:#a1a1aa;word-break:break-all;">${o.url}</p>
<p style="margin:0;font-size:13px;color:#a1a1aa;">Die Einladung gilt 14 Tage. Wenn du sie nicht erwartet hast, kannst du diese E-Mail ignorieren.</p>
</td></tr></table></td></tr></table></body></html>`,
  };
}
