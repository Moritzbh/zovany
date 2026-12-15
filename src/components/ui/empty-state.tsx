"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";

type EmptyStateAction = {
  label: string;
  href?: string;
  onClick?: () => void;
  variant?: "primary" | "outline" | "ghost";
  icon?: LucideIcon;
  external?: boolean;
};

export type EmptyStateProps = {
  icon: LucideIcon;
  title: string;
  description: string;
  primaryAction?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  // Optional supplementary hint block under the actions
  hint?: ReactNode;
  // Optional bullet list of "what you'll get" — shown above the actions
  benefits?: string[];
  // Container styling — choose "card" for boxed surface, "plain" for inline use
  surface?: "card" | "plain";
  className?: string;
};

function ActionButton({ action }: { action: EmptyStateAction }) {
  const Icon = action.icon;
  const variant = action.variant ?? "primary";
  const inner = (
    <>
      {Icon ? <Icon className="size-4" /> : null}
      {action.label}
    </>
  );
  if (action.href) {
    return (
      <Link
        href={action.href}
        target={action.external ? "_blank" : undefined}
        rel={action.external ? "noopener noreferrer" : undefined}
        className={cn(buttonVariants({ variant, size: "lg" }))}
      >
        {inner}
      </Link>
    );
  }
  return (
    <Button variant={variant} size="lg" onClick={action.onClick}>
      {inner}
    </Button>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  primaryAction,
  secondaryAction,
  hint,
  benefits,
  surface = "card",
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        surface === "card"
          ? "rounded-2xl border border-slate-200 bg-white p-10 sm:p-14"
          : "px-4 py-10",
        "flex flex-col items-center text-center",
        className,
      )}
    >
      <div className="relative">
        <div
          aria-hidden
          className="absolute inset-0 -z-0 rounded-full bg-gradient-to-br from-indigo-500/15 via-violet-500/15 to-orange-500/15 blur-2xl"
        />
        <div className="relative z-10 flex size-16 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm">
          <Icon className="size-7" strokeWidth={1.6} />
        </div>
      </div>

      <h3 className="mt-6 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
        {title}
      </h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
        {description}
      </p>

      {benefits && benefits.length > 0 ? (
        <ul className="mt-5 grid w-full max-w-md gap-2 text-left">
          {benefits.map((b) => (
            <li
              key={b}
              className="flex items-start gap-2.5 text-sm text-slate-600"
            >
              <span
                aria-hidden
                className="mt-1.5 size-1.5 shrink-0 rounded-full bg-gradient-to-br from-indigo-500 to-orange-500"
              />
              <span>{b}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {(primaryAction || secondaryAction) && (
        <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
          {primaryAction ? <ActionButton action={primaryAction} /> : null}
          {secondaryAction ? (
            <ActionButton action={{ variant: "outline", ...secondaryAction }} />
          ) : null}
        </div>
      )}

      {hint ? (
        <div className="mt-6 max-w-md rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-left text-xs leading-relaxed text-slate-500">
          {hint}
        </div>
      ) : null}
    </div>
  );
}
