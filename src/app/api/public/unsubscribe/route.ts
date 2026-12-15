import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import { unsubscribeConfirmationEmail } from "@/lib/email-templates/unsubscribe-confirmation";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const email = searchParams.get("email");
  const token = searchParams.get("token");

  if (!email || !token) {
    return new NextResponse(errorHtml("Ungültige Anfrage."), {
      status: 400,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  // Find contact by email
  const contact = await prisma.contact.findUnique({ where: { email } });

  if (!contact) {
    return new NextResponse(errorHtml("Kontakt nicht gefunden."), {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  // Verify token = sha256(contactId + email)
  const expectedToken = crypto
    .createHash("sha256")
    .update(contact.id + contact.email)
    .digest("hex");

  if (token !== expectedToken) {
    return new NextResponse(errorHtml("Ungültiger Token."), {
      status: 403,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  // Unsubscribe the contact
  await prisma.contact.update({
    where: { id: contact.id },
    data: {
      status: "unsubscribed",
      marketingConsent: false,
      unsubscribedAt: new Date(),
    },
  });

  // Send unsubscribe confirmation email
  const template = unsubscribeConfirmationEmail();
  await sendEmail({
    to: contact.email,
    subject: template.subject,
    html: template.html,
  });

  return new NextResponse(successHtml(), {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

function successHtml(): string {
  return `
<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Abmeldung erfolgreich</title>
  <style>
    body { margin:0; padding:0; background:#f4f4f5; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; }
    .card { background:#fff; border-radius:12px; padding:40px; max-width:480px; text-align:center; box-shadow:0 1px 3px rgba(0,0,0,0.1); }
    h1 { font-size:24px; color:#18181b; margin:0 0 12px; }
    p { font-size:16px; color:#52525b; margin:0; line-height:1.6; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Abmeldung erfolgreich</h1>
    <p>Du wurdest erfolgreich abgemeldet. Du wirst keine weiteren E-Mails von uns erhalten.</p>
  </div>
</body>
</html>
  `.trim();
}

function errorHtml(message: string): string {
  return `
<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Fehler</title>
  <style>
    body { margin:0; padding:0; background:#f4f4f5; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; }
    .card { background:#fff; border-radius:12px; padding:40px; max-width:480px; text-align:center; box-shadow:0 1px 3px rgba(0,0,0,0.1); }
    h1 { font-size:24px; color:#18181b; margin:0 0 12px; }
    p { font-size:16px; color:#52525b; margin:0; line-height:1.6; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Fehler</h1>
    <p>${message}</p>
  </div>
</body>
</html>
  `.trim();
}
