"use client";

import { useCallback, useState } from "react";
import { Upload, X, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface FileData {
  name: string;
  data: string; // Base64 (client mode) or URL (server mode)
  mimeType: string;
}

interface FileDropzoneProps {
  accept?: string;
  maxSizeMb?: number;
  multiple?: boolean;
  files: FileData[];
  onChange: (files: FileData[]) => void;
  label?: string;
  hint?: string;
  /** When set, files are uploaded to this endpoint instead of base64-encoded */
  uploadUrl?: string;
}

export function FileDropzone({
  accept = "image/*,application/pdf",
  maxSizeMb = 10,
  multiple = false,
  files,
  onChange,
  label = "Dateien hochladen",
  hint,
  uploadUrl,
}: FileDropzoneProps) {
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);

  const uploadToServer = useCallback(
    async (file: File): Promise<FileData | null> => {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(uploadUrl!, { method: "POST", body: formData });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Upload fehlgeschlagen" }));
        toast.error(err.error || "Upload fehlgeschlagen");
        return null;
      }

      const result = await res.json();
      return { name: result.name, data: result.url, mimeType: result.mimeType };
    },
    [uploadUrl]
  );

  const readAsBase64 = useCallback(
    (file: File): Promise<FileData> =>
      new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve({ name: file.name, data: reader.result as string, mimeType: file.type });
        reader.readAsDataURL(file);
      }),
    []
  );

  const processFiles = useCallback(
    async (fileList: FileList) => {
      const validFiles: File[] = [];
      for (const file of Array.from(fileList)) {
        if (file.size > maxSizeMb * 1024 * 1024) {
          toast.error(`"${file.name}" ist zu groß (max. ${maxSizeMb} MB)`);
          continue;
        }
        validFiles.push(file);
      }

      if (validFiles.length === 0) return;

      setUploading(true);
      try {
        const newFiles: FileData[] = [];
        for (const file of validFiles) {
          const result = uploadUrl
            ? await uploadToServer(file)
            : await readAsBase64(file);
          if (result) newFiles.push(result);
        }

        if (multiple) {
          onChange([...files, ...newFiles]);
        } else {
          onChange(newFiles.slice(0, 1));
        }
      } finally {
        setUploading(false);
      }
    },
    [files, maxSizeMb, multiple, onChange, uploadUrl, uploadToServer, readAsBase64]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer.files.length) processFiles(e.dataTransfer.files);
    },
    [processFiles]
  );

  const removeFile = (index: number) => {
    onChange(files.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
          dragOver
            ? "border-indigo-400 bg-indigo-50"
            : "border-slate-200 bg-slate-50/50 hover:border-slate-300"
        } ${uploading ? "pointer-events-none opacity-60" : ""}`}
      >
        {uploading ? (
          <>
            <Loader2 className="mb-3 h-8 w-8 animate-spin text-indigo-500" />
            <p className="text-sm font-medium text-slate-700">Wird hochgeladen…</p>
          </>
        ) : (
          <>
            <Upload className="mb-3 h-8 w-8 text-slate-400" />
            <p className="text-sm font-medium text-slate-700">{label}</p>
            {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
          </>
        )}
        <input
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={(e) => e.target.files && processFiles(e.target.files)}
          className="absolute inset-0 cursor-pointer opacity-0"
          disabled={uploading}
        />
      </div>

      {files.length > 0 && (
        <div className="space-y-2">
          {files.map((file, i) => (
            <div
              key={i}
              className="flex items-center gap-3 rounded-lg border border-slate-100 bg-white px-4 py-2.5"
            >
              {file.mimeType.startsWith("image/") ? (
                <img
                  src={file.data}
                  alt={file.name}
                  className="h-8 w-8 rounded object-cover"
                />
              ) : (
                <FileText className="h-5 w-5 text-slate-400" />
              )}
              <span className="flex-1 truncate text-sm text-slate-700">
                {file.name}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => removeFile(i)}
                className="h-7 w-7 p-0 text-slate-400 hover:text-red-500"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
