import { useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import type { RenderParameters } from "pdfjs-dist/types/src/display/api";
import { ComparisonSlider } from "@/features/documents/components/ComparisonSlider";
import { useDiffEngine } from "@/features/documents/hooks/useDiffEngine";
import type { DiffOptions } from "@pillar/shared";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

interface DiffViewportProps {
  versionAUrl: string | null;
  versionBUrl: string | null;
  pageNumber: number;
  options: DiffOptions;
  scale: number;
  onStats: (
    stats: {
      totalPixels: number;
      changedPixels: number;
      addedPixels: number;
      removedPixels: number;
      changePercent: number;
    } | null,
  ) => void;
}

export function DiffViewport({
  versionAUrl,
  versionBUrl,
  pageNumber,
  options,
  scale,
  onStats,
}: DiffViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Hidden canvases for raw rendering
  const hiddenCanvasARef = useRef<HTMLCanvasElement>(null);
  const hiddenCanvasBRef = useRef<HTMLCanvasElement>(null);

  // Display canvases
  const displayCanvasARef = useRef<HTMLCanvasElement>(null);
  const displayCanvasBRef = useRef<HTMLCanvasElement>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement>(null);
  const additionsCanvasRef = useRef<HTMLCanvasElement>(null);
  const deletionsCanvasRef = useRef<HTMLCanvasElement>(null);

  const [sliderPos, setSliderPos] = useState(50);
  const [error, setError] = useState<string | null>(null);

  const { computeDiff, diffResult, isComputing } = useDiffEngine();

  // Helper to hex to RGBA array
  const hexToRgba = (colorStr: string): [number, number, number, number] => {
    // This is a naive implementation assuming rgba string like "rgba(60, 180, 100, 0.5)"
    if (!colorStr.startsWith("rgb")) return [0, 0, 0, 1];

    const parts = colorStr
      .replace(/^rgba?\(/, "")
      .replace(/\)$/, "")
      .split(",");

    if (parts.length >= 3) {
      return [
        parseInt(parts[0].trim(), 10),
        parseInt(parts[1].trim(), 10),
        parseInt(parts[2].trim(), 10),
        parts[3] ? parseFloat(parts[3].trim()) : 1,
      ];
    }
    return [0, 0, 0, 1]; // fallback
  };

  useEffect(() => {
    let active = true;

    async function renderAndDiff() {
      if (!versionAUrl || !versionBUrl) return;
      if (!hiddenCanvasARef.current || !hiddenCanvasBRef.current) return;

      setError(null);

      try {
        // Load PDFs
        const taskA = pdfjsLib.getDocument({ url: versionAUrl }).promise;
        const taskB = pdfjsLib.getDocument({ url: versionBUrl }).promise;

        const [pdfA, pdfB] = await Promise.all([taskA, taskB]);
        if (!active) return;

        const maxPagesA = pdfA.numPages;
        const maxPagesB = pdfB.numPages;

        const pageToLoad = Math.min(pageNumber, Math.min(maxPagesA, maxPagesB));

        const pageA = await pdfA.getPage(pageToLoad);
        const pageB = await pdfB.getPage(pageToLoad);
        if (!active) return;

        // Render at configured DPI (usually scale=1 is 72dpi, so 150/72 = ~2.08)
        const renderScale = options.renderDpi / 72;
        const viewportA = pageA.getViewport({ scale: renderScale });
        const viewportB = pageB.getViewport({ scale: renderScale });

        const canvasA = hiddenCanvasARef.current;
        const canvasB = hiddenCanvasBRef.current;

        const ctxA = canvasA.getContext("2d", { willReadFrequently: true });
        const ctxB = canvasB.getContext("2d", { willReadFrequently: true });

        if (!ctxA || !ctxB) return;

        // Use the larger dimensions for both to ensure they align
        const width = Math.max(viewportA.width, viewportB.width);
        const height = Math.max(viewportA.height, viewportB.height);

        canvasA.width = width;
        canvasA.height = height;
        canvasB.width = width;
        canvasB.height = height;

        // Ensure white background
        ctxA.fillStyle = "white";
        ctxA.fillRect(0, 0, width, height);
        ctxB.fillStyle = "white";
        ctxB.fillRect(0, 0, width, height);

        await Promise.all([
          pageA.render({
            canvasContext: ctxA,
            viewport: viewportA,
          } as unknown as RenderParameters).promise,
          pageB.render({
            canvasContext: ctxB,
            viewport: viewportB,
          } as unknown as RenderParameters).promise,
        ]);

        if (!active) return;

        // Draw original versions to display canvases
        if (displayCanvasARef.current && displayCanvasBRef.current) {
          displayCanvasARef.current.width = width;
          displayCanvasARef.current.height = height;
          displayCanvasBRef.current.width = width;
          displayCanvasBRef.current.height = height;

          displayCanvasARef.current.getContext("2d")?.drawImage(canvasA, 0, 0);
          displayCanvasBRef.current.getContext("2d")?.drawImage(canvasB, 0, 0);
        }

        // Get pixel data for diff
        const imgDataA = ctxA.getImageData(0, 0, width, height);
        const imgDataB = ctxB.getImageData(0, 0, width, height);

        computeDiff({
          pixelsA: imgDataA.data,
          pixelsB: imgDataB.data,
          width,
          height,
          colorThreshold: options.colorThreshold,
          additionColor: hexToRgba(options.additionColor),
          deletionColor: hexToRgba(options.deletionColor),
        });
      } catch (err) {
        console.error("Diff render error:", err);
        setError("Failed to render and compare documents.");
      }
    }

    renderAndDiff();

    return () => {
      active = false;
    };
  }, [
    versionAUrl,
    versionBUrl,
    pageNumber,
    options.renderDpi,
    options.colorThreshold,
    options.additionColor,
    options.deletionColor,
    computeDiff,
  ]);

  // Handle diff result from worker
  useEffect(() => {
    if (!diffResult || !hiddenCanvasARef.current) return;

    const width = hiddenCanvasARef.current.width;
    const height = hiddenCanvasARef.current.height;

    const paintCanvas = (
      ref: React.RefObject<HTMLCanvasElement>,
      pixels: Uint8ClampedArray,
    ) => {
      const canvas = ref.current;
      if (!canvas) return;

      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Copy into a fresh ArrayBuffer-backed Uint8ClampedArray to satisfy
      // the ImageData constructor which does not accept SharedArrayBuffer.
      const fresh = new ArrayBuffer(pixels.byteLength);
      const copy = new Uint8ClampedArray(fresh);
      copy.set(pixels);
      const imgData = new ImageData(copy, width, height);
      ctx.putImageData(imgData, 0, 0);
    };

    paintCanvas(diffCanvasRef, diffResult.diffPixels);
    paintCanvas(additionsCanvasRef, diffResult.additionPixels);
    paintCanvas(deletionsCanvasRef, diffResult.deletionPixels);

    onStats(diffResult.stats);
  }, [diffResult, onStats]);

  if (!versionAUrl || !versionBUrl) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#111111] text-[#4A5568]">
        Select two versions to compare.
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#111111] text-[#D4796E]">
        {error}
      </div>
    );
  }

  return (
    <div
      id="diff-viewport-container"
      ref={containerRef}
      className="flex-1 relative overflow-auto bg-[#1A1A1A] p-8 flex items-center justify-center"
    >
      {isComputing && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-4">
            <div className="w-8 h-8 border-2 border-[#A68B5B] border-t-transparent rounded-full animate-spin" />
            <p className="text-[#A68B5B] font-medium animate-pulse">
              Computing Pixel Diff...
            </p>
          </div>
        </div>
      )}

      {/* Hidden processing canvases */}
      <canvas ref={hiddenCanvasARef} className="hidden" />
      <canvas ref={hiddenCanvasBRef} className="hidden" />

      {/* Scaled viewport wrapper */}
      <div
        className="relative shadow-2xl transition-transform origin-center"
        style={{ transform: `scale(${scale})` }}
      >
        {/* Version B (Right side of slider) */}
        <canvas ref={displayCanvasBRef} className="block w-full max-w-none" />

        {/* Version A (Left side of slider) */}
        <canvas
          ref={displayCanvasARef}
          className="absolute inset-0 max-w-none"
          style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
        />

        {/* Composite Diff Layer (Only in center area, or full? Usually full, but let's make it cover everything) */}
        <div className="absolute inset-0 pointer-events-none">
          {options.showAdditions && (
            <canvas
              ref={additionsCanvasRef}
              className="absolute inset-0 opacity-80"
            />
          )}
          {options.showDeletions && (
            <canvas
              ref={deletionsCanvasRef}
              className="absolute inset-0 opacity-80"
            />
          )}
        </div>
      </div>

      <ComparisonSlider position={sliderPos} onChange={setSliderPos} />
    </div>
  );
}
