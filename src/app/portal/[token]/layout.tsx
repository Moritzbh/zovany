import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Kundenportal",
  description: "Ihr persönliches Kundenportal",
};

export default function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        ["--portal-primary" as string]: "#6366F1",
        ["--portal-secondary" as string]: "#0F172A",
        ["--portal-accent" as string]: "#06B6D4",
      }}
    >
      {children}
    </div>
  );
}
