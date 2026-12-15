import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendEmail, BASE_URL } from "@/lib/email";

/**
 * Vercel Cron: runs daily.
 * For every user whose account is between 7 and 14 days old AND who has not
 * yet received the day-seven trigger AND who has not submitted post-aha
 * survey, we:
 *   1. Set OnboardingProgress.daySevenEmailSentAt + daySevenSurveyShownAt
 *      so the in-app modal will fire on next visit.
 *   2. Send a personal Resend email nudging them back into the product.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (
    !process.env.CRON_SECRET ||
    authHeader !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  try {
    const candidates = await prisma.user.findMany({
      where: {
        createdAt: {
          lt: sevenDaysAgo,
          gt: fourteenDaysAgo,
        },
        deletedAt: null,
        emailVerified: true,
        onboardingProgress: {
          OR: [
            { daySevenEmailSentAt: null },
            { daySevenSurveyShownAt: null },
          ],
          postAhaSurveySubmittedAt: null,
        },
      },
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
        agency: { select: { name: true, subscriptionPlan: true } },
        onboardingProgress: { select: { id: true } },
      },
    });

    let processed = 0;
    let emailed = 0;

    for (const user of candidates) {
      // Mark in DB so we don't trigger again. Both fields together drive the
      // in-app survey modal next time the user lands on a dashboard route.
      await prisma.onboardingProgress.upsert({
        where: { userId: user.id },
        update: {
          daySevenEmailSentAt: now,
          daySevenSurveyShownAt: now,
        },
        create: {
          userId: user.id,
          daySevenEmailSentAt: now,
          daySevenSurveyShownAt: now,
        },
      });
      processed++;

      // Send email — fire-and-forget, but await so we don't blow Resend rate limits
      const firstName = (user.name || "").split(" ")[0] || "";
      const greeting = firstName ? `Hi ${firstName},` : "Hi,";
      const link = `${BASE_URL}/dashboard`;

      try {
        await sendEmail({
          to: user.email,
          fromName: "Zovany Team",
          subject:
            "Wie läuft's bei Zovany? — kurze Frage von mir persönlich",
          html: `<!DOCTYPE html><html lang="de"><body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:40px 20px;">
  <tr><td align="center">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e4e4e7;">
      <tr><td style="padding:40px 40px 24px;">
        <p style="margin:0 0 16px;font-size:16px;color:#0f172a;line-height:1.55;">${greeting}</p>
        <p style="margin:0 0 16px;font-size:15px;color:#3f3f46;line-height:1.65;">
          du nutzt Zovany jetzt seit einer Woche — Zeit für eine ehrliche Frage:<br/>
          <strong>Was läuft gut, was nervt dich gerade?</strong>
        </p>
        <p style="margin:0 0 16px;font-size:15px;color:#3f3f46;line-height:1.65;">
          Beim nächsten Login findest du eine 1-Klick-Frage — 30 Sekunden, kein Formular-Marathon.
          Dein Feedback fließt direkt in die nächste Iteration.
        </p>
        <p style="margin:24px 0 0;">
          <a href="${link}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#f97316;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;">Bei Zovany weitermachen</a>
        </p>
        <p style="margin:24px 0 0;font-size:14px;color:#52525b;line-height:1.6;">
          Antworte gern direkt auf diese Mail, wenn dir lieber ist persönlich zu schreiben.
        </p>
        <p style="margin:24px 0 0;font-size:14px;color:#52525b;">
          — Zovany Team
        </p>
      </td></tr>
      <tr><td style="padding:18px 40px;border-top:1px solid #e4e4e7;">
        <p style="margin:0;font-size:11px;color:#a1a1aa;">© ${new Date().getFullYear()} Zovany.</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`,
        });
        emailed++;
      } catch (err) {
        console.error("[day-seven cron] email send failed", user.email, err);
      }
    }

    return NextResponse.json({
      success: true,
      candidates: candidates.length,
      processed,
      emailed,
    });
  } catch (error) {
    console.error("[day-seven cron] failed", error);
    return NextResponse.json({ error: "Cron job failed" }, { status: 500 });
  }
}
