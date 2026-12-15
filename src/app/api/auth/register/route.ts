import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { NextResponse } from "next/server";
import { sendEmail, BASE_URL } from "@/lib/email";
import { accountVerificationEmail } from "@/lib/email-templates/account-verification";

export async function POST(req: Request) {
  try {
    const { email, password, name, agencyName } = await req.json();

    if (!email || !password || !agencyName) {
      return NextResponse.json(
        { error: "Email, Passwort und Agenturname sind erforderlich" },
        { status: 400 }
      );
    }

    if (typeof password !== "string" || password.length < 10) {
      return NextResponse.json(
        { error: "Passwort muss mindestens 10 Zeichen lang sein" },
        { status: 400 }
      );
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      return NextResponse.json(
        { error: "Passwort muss Groß-/Kleinbuchstaben und eine Zahl enthalten" },
        { status: 400 }
      );
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: "Ein Account mit dieser E-Mail existiert bereits" },
        { status: 400 }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const verificationToken = crypto.randomUUID();

    const agency = await prisma.agency.create({
      data: {
        name: agencyName,
        // Self-serve signups land in DEMO (BYOK) — paid plans are upgraded later via Stripe.
        subscriptionPlan: "DEMO",
        users: {
          create: {
            email,
            name,
            hashedPassword,
            role: "ADMIN",
            emailVerified: false,
            verificationToken,
            verificationSentAt: new Date(),
          },
        },
      },
      include: { users: true },
    });

    // Send verification email (non-blocking)
    try {
      const verificationUrl = `${BASE_URL}/api/auth/verify-email?token=${verificationToken}`;
      const template = accountVerificationEmail(verificationUrl);
      await sendEmail({
        to: email,
        subject: template.subject,
        html: template.html,
      });
    } catch (emailError) {
      console.error("[register] Failed to send verification email:", emailError);
    }

    return NextResponse.json({
      user: {
        id: agency.users[0].id,
        email: agency.users[0].email,
        name: agency.users[0].name,
      },
    });
  } catch (error) {
    console.error("Registration error occurred", error);
    return NextResponse.json(
      { error: "Registrierung fehlgeschlagen" },
      { status: 500 }
    );
  }
}
