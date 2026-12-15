import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import Image from "next/image";
import Link from "next/link";
import { SessionProvider } from "@/components/layout/session-provider";
import { ALTE_OBERFLAECHE } from "@/config/features";

export default async function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const onboardingCompleted = (session.user as unknown as { onboardingCompleted?: boolean }).onboardingCompleted;

  if (onboardingCompleted) {
    redirect(ALTE_OBERFLAECHE ? "/dashboard" : "/tagesreport");
  }

  return (
    <SessionProvider>
      <div className="relative flex min-h-screen flex-col bg-white overflow-hidden">
        {/* Ambient glow blobs */}
        <div className="pointer-events-none absolute -top-40 -right-40 h-[500px] w-[500px] rounded-full bg-indigo-50/40 blur-[120px]" />
        <div className="pointer-events-none absolute -bottom-40 -left-40 h-[400px] w-[400px] rounded-full bg-violet-50/30 blur-[100px]" />

        {/* Header */}
        <div className="relative z-10 flex h-16 items-center px-6 border-b border-slate-100 bg-white/80 backdrop-blur-sm">
          <Link href="/">
            <Image src="/orange.png" alt="Zovany" width={160} height={122} className="h-12 w-auto" />
          </Link>
        </div>

        {/* Content */}
        <div className="relative z-10 flex flex-1 items-center justify-center px-6 py-12">
          <div className="w-full max-w-2xl animate-app-fade-in">
            {children}
          </div>
        </div>
      </div>
    </SessionProvider>
  );
}
