import { useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import type { RenderParameters } from "pdfjs-dist/types/src/display/api";
import type { RenderTask } from "pdfjs-dist";
import { ZoomIn, ZoomOut, Maximize } from "lucide-react";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

interface PdfCanvasProps {
  blob: Blob | null;
  pageNumber: number;
  onNumPages: (pages: number) => void;
  scale?: number;
}

export function PdfCanvas({
  blob,
  pageNumber,
  onNumPages,
  scale: initialScale = 1,
}: PdfCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(initialScale);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function renderPage() {
      if (!blob || !canvasRef.current || !containerRef.current) return;
      setError(null);

      try {
        const url = URL.createObjectURL(blob);
        const loadingTask = pdfjsLib.getDocument({ url });
        const pdf = await loadingTask.promise;

        if (!active) return;
        onNumPages(pdf.numPages);

        const page = await pdf.getPage(Math.min(pageNumber, pdf.numPages));
        if (!active) return;

        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const context = canvas.getContext("2d");

        if (!context) return;

        canvas.height = viewport.height;
        canvas.width = viewport.width;

        if (renderTaskRef.current) {
          await renderTaskRef.current.cancel();
        }

        const renderContext = {
          canvasContext: context,
          viewport: viewport,
        } as unknown as RenderParameters;

        renderTaskRef.current = page.render(renderContext);
        await renderTaskRef.current.promise;
        renderTaskRef.current = null;

        URL.revokeObjectURL(url);
      } catch (err) {
        if (
          err instanceof Error &&
          err.name !== "RenderingCancelledException"
        ) {
          console.error("Error rendering PDF:", err);
          setError("Failed to load PDF");
        }
      }
    }

    renderPage();

    return () => {
      active = false;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
    };
  }, [blob, pageNumber, scale, onNumPages]);

  const handleZoomIn = () => setScale((s) => Math.min(s + 0.5, 5));
  const handleZoomOut = () => setScale((s) => Math.max(s - 0.5, 0.5));
  const handleResetZoom = () => setScale(initialScale);

  if (!blob) {
    return (
      <div className="flex items-center justify-center h-full bg-[#111111] border border-[#1A1A1A] text-[#4A5568]">
        Select a blueprint to view
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-full bg-[#111111] border border-[#1A1A1A] text-[#D4796E]">
        {error}
      </div>
    );
  }

  return (
    <div className="relative w-full h-full flex flex-col bg-[#0A0A0A]">
      <div className="absolute top-4 right-4 z-10 flex items-center gap-2 bg-[#111111]/80 backdrop-blur-sm border border-[#1A1A1A] p-1 rounded">
        <button
          onClick={handleZoomOut}
          className="p-1.5 text-[#718096] hover:text-white transition-colors"
          title="Zoom Out"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <span className="text-xs text-white font-mono min-w-[3ch] text-center">
          {Math.round(scale * 100)}%
        </span>
        <button
          onClick={handleZoomIn}
          className="p-1.5 text-[#718096] hover:text-white transition-colors"
          title="Zoom In"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <div className="w-px h-4 bg-[#1A1A1A] mx-1" />
        <button
          onClick={handleResetZoom}
          className="p-1.5 text-[#718096] hover:text-white transition-colors"
          title="Reset Zoom"
        >
          <Maximize className="h-4 w-4" />
        </button>
      </div>

      <div
        ref={containerRef}
        className="flex-1 overflow-auto bg-[#111111] flex items-center justify-center p-8"
      >
        <canvas
          ref={canvasRef}
          className="shadow-2xl max-w-none transition-transform origin-center"
        />
      </div>
    </div>
  );
}
