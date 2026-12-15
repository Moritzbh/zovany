"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Globe, Loader2, AlertCircle } from "lucide-react";

const industries = [
  "E-Commerce",
  "SaaS / Software",
  "Gastronomie",
  "Einzelhandel",
  "Dienstleistung",
  "Gesundheit & Fitness",
  "Immobilien",
  "Bildung",
  "Mode & Beauty",
  "Technologie",
  "Sonstiges",
];

export function ClientImportForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [industry, setIndustry] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, website, industry }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Fehler beim Erstellen");
        setLoading(false);
        return;
      }

      router.push(`/clients/${data.client.id}`);
    } catch {
      setError("Ein Fehler ist aufgetreten");
      setLoading(false);
    }
  }

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Globe className="h-4 w-4" />
          Neuen Kunden importieren
        </CardTitle>
        <CardDescription>
          Gib die Website-URL ein und die KI erstellt automatisch einen
          Styleguide, analysiert die Marke und schlägt Strategien vor.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="name">Kundenname *</Label>
            <Input
              id="name"
              placeholder="z.B. Musterfirma GmbH"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="website">Website-URL</Label>
            <Input
              id="website"
              type="url"
              placeholder="https://www.beispiel.de"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Die KI crawlt die Website und extrahiert Markeninformationen
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="industry">Branche</Label>
            <Select value={industry} onValueChange={(v) => setIndustry(v ?? "")}>
              <SelectTrigger>
                <SelectValue placeholder="Branche auswählen" />
              </SelectTrigger>
              <SelectContent>
                {industries.map((ind) => (
                  <SelectItem key={ind} value={ind}>
                    {ind}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Website wird analysiert...
              </>
            ) : (
              "Kunden importieren"
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
