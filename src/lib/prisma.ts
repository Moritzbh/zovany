import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  // Strip sslmode from URL to avoid pg v8+ deprecation warning.
  // SSL is configured via Pool options instead.
  const rawUrl = process.env.DATABASE_URL || "";
  const url = new URL(rawUrl);
  url.searchParams.delete("sslmode");
  // Supabase-Pooler im Transaktionsmodus (Port 6543) statt Sessionmodus (5432): der Sessionmodus erlaubt im
  // kostenlosen Plan 15 Verbindungen, jede Vercel-Funktion hält einen eigenen Pool. Nur per Schalter, nie in Produktion.
  if (process.env.DATABASE_TRANSACTION_POOLER === "1" && (url.port === "" || url.port === "5432")) url.port = "6543";
  const cleanUrl = url.toString();
  const poolMax = Number(process.env.DATABASE_POOL_MAX || "");

  const pool = new Pool({
    connectionString: cleanUrl,
    ...(Number.isFinite(poolMax) && poolMax > 0 ? { max: poolMax } : {}),
    // Lokal gegen die Dev-Datenbank (Supabase-Pooler, eigene CA): DATABASE_SSL_NO_VERIFY=1 setzen. In Produktion nie.
    ssl: process.env.ZOVANY_LOCAL_DB === "1" && ["127.0.0.1","localhost","db"].includes(url.hostname) ? false : { rejectUnauthorized: process.env.DATABASE_SSL_NO_VERIFY !== "1" },
  });
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
