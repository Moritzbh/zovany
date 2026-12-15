"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Eraser, Undo2 } from "lucide-react";

interface CanvasPainterProps {
  imageUrl: string;
  onMaskGenerated: (maskBlob: Blob) => void;
}

export function CanvasPainter({ imageUrl, onMaskGenerated }: CanvasPainterProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [brushSize, setBrushSize] = useState(30);
  const [strokes, setStrokes] = useState<ImageData[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);
    };
    img.src = imageUrl;
  }, [imageUrl]);

  const startDrawing = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Save state for undo
      setStrokes((prev) => [...prev, ctx.getImageData(0, 0, canvas.width, canvas.height)]);

      setIsDrawing(true);
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const x = (e.clientX - rect.left) * scaleX;
      const y = (e.clientY - rect.top) * scaleY;

      ctx.beginPath();
      ctx.arc(x, y, brushSize * scaleX, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 0, 0, 0.4)";
      ctx.fill();
    },
    [brushSize]
  );

  const draw = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!isDrawing) return;
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const x = (e.clientX - rect.left) * scaleX;
      const y = (e.clientY - rect.top) * scaleY;

      ctx.beginPath();
      ctx.arc(x, y, brushSize * scaleX, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 0, 0, 0.4)";
      ctx.fill();
    },
    [isDrawing, brushSize]
  );

  const stopDrawing = useCallback(() => {
    setIsDrawing(false);
  }, []);

  function undo() {
    const canvas = canvasRef.current;
    if (!canvas || strokes.length === 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const lastStroke = strokes[strokes.length - 1];
    ctx.putImageData(lastStroke, 0, 0);
    setStrokes((prev) => prev.slice(0, -1));
  }

  function generateMask() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Create mask canvas
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = canvas.width;
    maskCanvas.height = canvas.height;
    const maskCtx = maskCanvas.getContext("2d");
    if (!maskCtx) return;

    // Get canvas image data
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;

    // Create mask: transparent where red overlay is, black elsewhere
    const maskData = maskCtx.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      // Check if pixel has red overlay (painted area)
      if (r > 150 && g < 100 && b < 100) {
        // Transparent (area to edit)
        maskData.data[i] = 0;
        maskData.data[i + 1] = 0;
        maskData.data[i + 2] = 0;
        maskData.data[i + 3] = 0;
      } else {
        // Black (area to keep)
        maskData.data[i] = 0;
        maskData.data[i + 1] = 0;
        maskData.data[i + 2] = 0;
        maskData.data[i + 3] = 255;
      }
    }

    maskCtx.putImageData(maskData, 0, 0);

    maskCanvas.toBlob((blob) => {
      if (blob) onMaskGenerated(blob);
    }, "image/png");
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <Label className="text-xs">Pinsel: {brushSize}px</Label>
          <input
            type="range"
            min="5"
            max="80"
            value={brushSize}
            onChange={(e) => setBrushSize(Number(e.target.value))}
            className="w-24"
          />
        </div>
        <Button variant="outline" size="sm" onClick={undo} disabled={strokes.length === 0}>
          <Undo2 className="mr-1 h-3 w-3" />
          Rückgängig
        </Button>
        <Button variant="outline" size="sm" onClick={() => {
          const canvas = canvasRef.current;
          if (!canvas) return;
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0);
          };
          img.src = imageUrl;
          setStrokes([]);
        }}>
          <Eraser className="mr-1 h-3 w-3" />
          Alles löschen
        </Button>
        <Button size="sm" onClick={generateMask}>
          Maske erstellen
        </Button>
      </div>
      <div className="overflow-hidden rounded-lg border">
        <canvas
          ref={canvasRef}
          className="w-full cursor-crosshair"
          onMouseDown={startDrawing}
          onMouseMove={draw}
          onMouseUp={stopDrawing}
          onMouseLeave={stopDrawing}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Male über den Bereich, den du ändern möchtest. Klicke dann &quot;Maske
        erstellen&quot;.
      </p>
    </div>
  );
}
