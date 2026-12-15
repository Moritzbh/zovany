"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { ArrowLeft, ArrowRight, FileText, CheckCircle2 } from "lucide-react";

interface FileData {
  name: string;
  data: string;
  mimeType: string;
}

interface Props {
  documents: FileData[];
  onChange: (docs: FileData[]) => void;
  onNext: () => void;
  onBack: () => void;
}

const fileTypeBadges = ["PDF", "PNG", "JPG", "SVG"];

export function StepDocuments({ documents, onChange, onNext, onBack }: Props) {
  const [uploadCount, setUploadCount] = useState(0);
  const [prevDocLength, setPrevDocLength] = useState(documents.length);

  // Track upload progress by counting new documents
  useEffect(() => {
    if (documents.length > prevDocLength) {
      setUploadCount((c) => c + (documents.length - prevDocLength));
    }
    setPrevDocLength(documents.length);
  }, [documents.length, prevDocLength]);

  return (
    <div className="animate-app-fade-in">
      <div className="flex items-center gap-2">
        <h2 className="text-[22px] font-bold tracking-tight text-slate-900">
          Dokumente
        </h2>
        <Badge
          variant="secondary"
          className="text-[10px] bg-slate-50 text-slate-400"
        >
          Optional
        </Badge>
      </div>
      <p className="mt-1.5 text-[14px] text-slate-500">
        Lade Brand Guidelines, Portfolios oder andere Dokumente hoch.
      </p>

      <div className="mt-8 surface-elevated rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50">
            <FileText className="h-[18px] w-[18px] text-emerald-600" />
          </div>
          <div>
            <p className="text-[13px] font-semibold text-slate-700">
              Dokumente hochladen
            </p>
            <p className="text-[11px] text-slate-400">
              PDF oder Bilder, max. 10 MB pro Datei
            </p>
          </div>
        </div>
        <FileDropzone
          accept="application/pdf,image/*"
          maxSizeMb={10}
          multiple
          files={documents}
          onChange={onChange}
          label="Dateien hierher ziehen oder klicken"
          hint="PDF oder Bilder, max. 10 MB pro Datei"
          uploadUrl="/api/upload"
        />

        {/* Upload success indicator */}
        {documents.length > 0 && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-100 px-3 py-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
            <span className="text-[12px] text-emerald-700 font-medium">
              {documents.length} {documents.length === 1 ? "Datei" : "Dateien"} hochgeladen
            </span>
            <span className="text-[11px] text-emerald-500 ml-auto">
              {documents.map((d) => d.name).join(", ")}
            </span>
          </div>
        )}

        {/* File type badges */}
        <div className="mt-3 flex items-center gap-1.5">
          <span className="text-[10px] text-slate-400">
            Unterstützte Formate:
          </span>
          {fileTypeBadges.map((type) => (
            <span
              key={type}
              className="rounded-full bg-slate-100 text-[10px] text-slate-500 px-2.5 py-0.5"
            >
              {type}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-10 flex gap-3">
        <Button
          variant="outline"
          onClick={onBack}
          className="gap-2 rounded-xl h-11"
        >
          <ArrowLeft className="h-4 w-4" />
          Zurück
        </Button>
        {documents.length > 0 ? (
          <Button
            onClick={onNext}
            className="flex-1 gap-2 rounded-xl h-11 bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:opacity-90 transition-opacity"
          >
            Weiter
            <ArrowRight className="h-4 w-4" />
          </Button>
        ) : (
          <Button
            variant="ghost"
            onClick={onNext}
            className="flex-1 gap-2 rounded-xl h-11 text-slate-500 hover:text-slate-700"
          >
            Überspringen
            <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
