import { prisma } from "@/lib/prisma";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";

const COOKIE_NAME = "portal-session";

function getJwtSecret() {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is not set");
  return new TextEncoder().encode(secret + "-portal");
}

const PORTAL_INCLUDE = {
  client: {
    include: {
      agency: true,
    },
  },
  users: {
    select: {
      id: true,
      email: true,
      name: true,
      status: true,
      passwordHash: true,
    },
  },
} as const;

/**
 * Verify a portal access by token OR subdomain.
 * Tries token first, then falls back to subdomain lookup.
 */
export async function verifyPortalToken(tokenOrSubdomain: string) {
  // Try by token first
  let portalAccess = await prisma.clientPortalAccess.findUnique({
    where: { token: tokenOrSubdomain },
    include: PORTAL_INCLUDE,
  });

  // Fallback: try by subdomain
  if (!portalAccess) {
    portalAccess = await prisma.clientPortalAccess.findUnique({
      where: { subdomain: tokenOrSubdomain },
      include: PORTAL_INCLUDE,
    });
  }

  if (!portalAccess || !portalAccess.isActive) {
    return null;
  }

  return portalAccess;
}

export async function createPortalSession(
  token: string,
  email: string,
  password: string
) {
  const portalAccess = await prisma.clientPortalAccess.findUnique({
    where: { token },
    include: {
      users: {
        where: { email: email.toLowerCase() },
      },
    },
  });

  if (!portalAccess || !portalAccess.isActive) {
    console.log(`[Portal Auth] No portal access found or inactive for token`);
    return null;
  }

  const user = portalAccess.users[0];
  if (!user) {
    console.log(`[Portal Auth] No user found for email: ${email.toLowerCase()}`);
    return null;
  }
  if (!user.passwordHash) {
    console.log(`[Portal Auth] User ${email} has no password set (status: ${user.status})`);
    return null;
  }

  const isValid = await bcrypt.compare(password, user.passwordHash);
  if (!isValid) {
    console.log(`[Portal Auth] Invalid password for user: ${email}`);
    return null;
  }

  const jwt = await new SignJWT({
    portalAccessId: portalAccess.id,
    portalUserId: user.id,
    clientId: portalAccess.clientId,
    token: portalAccess.token,
    email: user.email,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());

  return jwt;
}

export async function getPortalSession(request: Request) {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;

  const cookies = Object.fromEntries(
    cookieHeader.split(";").map((c) => {
      const [key, ...val] = c.trim().split("=");
      return [key, val.join("=")];
    })
  );

  const sessionToken = cookies[COOKIE_NAME];
  if (!sessionToken) return null;

  try {
    const { payload } = await jwtVerify(sessionToken, getJwtSecret());
    return {
      portalAccessId: payload.portalAccessId as string,
      portalUserId: (payload.portalUserId as string) || "",
      clientId: payload.clientId as string,
      token: payload.token as string,
      email: (payload.email as string) || undefined,
    };
  } catch {
    return null;
  }
}

export async function setPortalPassword(
  token: string,
  email: string,
  password: string
) {
  const portalAccess = await prisma.clientPortalAccess.findUnique({
    where: { token },
    include: {
      users: {
        where: { email: email.toLowerCase() },
      },
    },
  });

  if (!portalAccess || !portalAccess.isActive) {
    return null;
  }

  const user = portalAccess.users[0];
  if (!user) {
    return null;
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const updated = await prisma.portalUser.update({
    where: { id: user.id },
    data: { passwordHash, status: "active" },
  });

  return updated;
}

export function getPortalCookieName() {
  return COOKIE_NAME;
}
