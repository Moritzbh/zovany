import Link from "next/link";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <header className="border-b border-slate-100">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <Image src="/orange.png" alt="Zovany" width={240} height={183} className="h-10 w-auto" />
          </Link>
          <Link
            href="/"
            className="flex items-center gap-1.5 text-[13px] text-slate-400 hover:text-slate-600 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Zurück
          </Link>
        </div>
      </header>

      {/* Content */}
      <main className="mx-auto max-w-4xl px-6 py-16">
        {children}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-100 py-8">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-center gap-6 px-6">
          <Link href="/impressum" className="text-[13px] text-slate-400 hover:text-slate-600 transition-colors">
            Impressum
          </Link>
          <Link href="/datenschutz" className="text-[13px] text-slate-400 hover:text-slate-600 transition-colors">
            Datenschutz
          </Link>
          <Link href="/agb" className="text-[13px] text-slate-400 hover:text-slate-600 transition-colors">
            AGB
          </Link>
          <Link href="/cookies" className="text-[13px] text-slate-400 hover:text-slate-600 transition-colors">
            Cookies
          </Link>
          <Link href="/widerruf" className="text-[13px] text-slate-400 hover:text-slate-600 transition-colors">
            Widerruf
          </Link>
        </div>
        <p className="mt-4 text-center text-[12px] text-slate-300">
          &copy; {new Date().getFullYear()} Zovany &mdash; Max Mustermann
        </p>
      </footer>
    </div>
  );
}
