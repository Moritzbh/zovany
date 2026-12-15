import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";

/**
 * Lokale Vorschau ohne Passwort: nur im Dev-Server (`next dev`), nur mit LOKAL_OHNE_PASSWORT=1 und nur auf localhost.
 * Die E-Mail reicht dann. In Produktion greift das nie (NODE_ENV ist dort immer „production“).
 */
function lokalOhnePasswort(request: Request | undefined): boolean {
  if (process.env.NODE_ENV !== "development" || process.env.LOKAL_OHNE_PASSWORT !== "1") return false;
  try {
    const host = new URL(request?.url ?? "").hostname;
    return host === "localhost" || host === "127.0.0.1";
  } catch {
    return false;
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        const ohnePasswort = lokalOhnePasswort(request);
        if (!credentials?.email || (!credentials?.password && !ohnePasswort)) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email: credentials.email as string },
          include: { agency: true },
        });

        if (!user || (!user.hashedPassword && !ohnePasswort)) {
          return null;
        }

        const isPasswordValid =
          ohnePasswort || (await bcrypt.compare(credentials.password as string, user.hashedPassword!));

        if (!isPasswordValid) {
          return null;
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          agencyId: user.agencyId,
          role: user.role,
          isPlatformAdmin: user.isPlatformAdmin,
          emailVerified: user.emailVerified,
          onboardingCompleted: user.agency.onboardingCompleted,
          subscriptionPlan: user.agency.subscriptionPlan,
          pendingActivation: user.agency.pendingActivation,
        };
      },
    }),
  ],
  events: {
    async signIn({ user }) {
      if (user?.id) {
        await prisma.loginActivity.create({
          data: {
            userId: user.id,
            device: "Web",
          },
        }).catch(() => {});
      }
    },
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.agencyId = (user as { agencyId: string }).agencyId;
        token.role = (user as { role: string }).role;
        token.isPlatformAdmin = (user as { isPlatformAdmin: boolean }).isPlatformAdmin;
        token.emailVerified = (user as { emailVerified: boolean }).emailVerified;
        token.onboardingCompleted = (user as { onboardingCompleted: boolean }).onboardingCompleted;
        token.subscriptionPlan = (user as { subscriptionPlan: string }).subscriptionPlan;
        token.pendingActivation = (user as { pendingActivation: boolean }).pendingActivation;
        token.lastDbCheck = Date.now();
      }
      // Re-check DB if:
      // - email not yet verified, onboarding incomplete, or pending activation (can flip on)
      // - more than 5 minutes since last DB check (catches admin downgrades, plan changes,
      //   re-locks). Without this, an admin who flips pendingActivation true again would
      //   only take effect after the next token refresh (~30 days).
      const lastCheck = (token.lastDbCheck as number | undefined) ?? 0;
      const isStale = Date.now() - lastCheck > 5 * 60 * 1000;
      const needsRefresh =
        !token.emailVerified || !token.onboardingCompleted || token.pendingActivation || isStale;
      if (needsRefresh && token.sub) {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.sub },
          select: {
            emailVerified: true,
            agency: {
              select: {
                onboardingCompleted: true,
                subscriptionPlan: true,
                pendingActivation: true,
              },
            },
          },
        });
        if (dbUser?.emailVerified) {
          token.emailVerified = true;
        }
        if (dbUser?.agency?.onboardingCompleted) {
          token.onboardingCompleted = true;
        }
        if (dbUser?.agency) {
          token.subscriptionPlan = dbUser.agency.subscriptionPlan;
          token.pendingActivation = dbUser.agency.pendingActivation;
        }
        token.lastDbCheck = Date.now();
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub!;
        (session.user as unknown as { agencyId: string }).agencyId =
          token.agencyId as string;
        (session.user as unknown as { role: string }).role = token.role as string;
        (session.user as unknown as { isPlatformAdmin: boolean }).isPlatformAdmin =
          token.isPlatformAdmin as boolean;
        (session.user as unknown as { emailVerified: boolean }).emailVerified =
          token.emailVerified as boolean;
        (session.user as unknown as { onboardingCompleted: boolean }).onboardingCompleted =
          token.onboardingCompleted as boolean;
        (session.user as unknown as { subscriptionPlan: string }).subscriptionPlan =
          (token.subscriptionPlan as string) ?? "FREE";
        (session.user as unknown as { pendingActivation: boolean }).pendingActivation =
          (token.pendingActivation as boolean) ?? false;
      }
      return session;
    },
  },
});
