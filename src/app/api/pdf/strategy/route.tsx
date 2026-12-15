import { brandZugriff } from "@/lib/brand-zugriff";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { launchBrowser } from "@/lib/puppeteer";

export const maxDuration = 60;

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");

  if (!clientId) {
    return NextResponse.json({ error: "clientId erforderlich" }, { status: 400 });
  }
  const access = await brandZugriff(clientId);
  if (access.error) return access.error;


  // Find the latest completed strategy
  const strategy = await prisma.strategy.findFirst({
    where: { clientId, status: "COMPLETED" },
    orderBy: { createdAt: "desc" },
    select: { manusHtmlContent: true },
  });

  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { name: true },
  });

  if (!strategy?.manusHtmlContent) {
    return NextResponse.json({ error: "Keine Strategie gefunden" }, { status: 404 });
  }

  let browser;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setOfflineMode(true);
    await page.setContent(strategy.manusHtmlContent, {
      waitUntil: "load",
      timeout: 30000,
    });

    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "10mm", bottom: "10mm", left: "10mm", right: "10mm" },
    });

    const safeName = (client?.name || "Strategie").replace(/[^a-zA-Z0-9äöüÄÖÜß\s-]/g, "_").trim();

    return new Response(Buffer.from(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safeName}_Meta_Ads_Strategie.pdf"`,
      },
    });
  } catch (error) {
    console.error("Strategy PDF generation error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "PDF konnte nicht erstellt werden" },
      { status: 500 }
    );
  } finally {
    await browser?.close();
  }
}
