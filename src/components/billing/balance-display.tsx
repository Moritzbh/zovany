"use client";

import { useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

export function BalanceDisplay() {
  const [balanceCents, setBalanceCents] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/billing/balance")
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.balanceCents === "number") {
          setBalanceCents(data.balanceCents);
        }
      })
      .catch(() => {});
  }, []);

  if (balanceCents === null) return null;

  const credits = balanceCents.toLocaleString("de-DE");
  const colorClass =
    balanceCents > 500
      ? "text-emerald-400"
      : balanceCents >= 100
        ? "text-amber-400"
        : "text-red-400";

  return (
    <div className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-3 py-2 mb-2">
      <Wallet className="h-3.5 w-3.5 text-slate-500" />
      <span className="text-[11px] text-slate-500">Credits:</span>
      <span className={cn("text-[12px] font-semibold", colorClass)}>
        {credits}
      </span>
    </div>
  );
}
