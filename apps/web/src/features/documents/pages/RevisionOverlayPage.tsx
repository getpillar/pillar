import { VersionSelector } from "@/features/documents/components/VersionSelector";
import { DiffControls } from "@/features/documents/components/DiffControls";
import { DiffViewport } from "@/features/documents/components/DiffViewport";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";

import { useRevisionOverlay } from "@/features/documents/hooks/useRevisionOverlay";

export default function RevisionOverlayPage() {
  const {
    projectId,
    documentId,
    navigate,
    versionA,
    setVersionA,
    versionB,
    setVersionB,
    pageNumber,
    setPageNumber,
    scale,
    setScale,
    stats,
    setStats,
    options,
    setOptions,
    compareQuery,
    verAUrl,
    verBUrl,
  } = useRevisionOverlay();

  if (!projectId || !documentId) {
    return (
      <div className="h-screen bg-[#0A0A0A] flex flex-col items-center justify-center text-[#4A5568]">
        <p>Invalid Document Reference</p>
        <button
          onClick={() => navigate(-1)}
          className="mt-4 text-[#A68B5B] hover:underline"
        >
          Go Back
        </button>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-[#0A0A0A] overflow-hidden">
      {/* Header */}
      <header className="h-16 border-b border-[#1A1A1A] bg-[#111111] flex items-center justify-between px-6 shrink-0">
        <div className="flex items-center gap-4">
          <button
            onClick={() =>
              navigate(
                `/projects/${projectId}/document-versions?documentId=${documentId}`,
              )
            }
            className="p-1.5 text-[#718096] hover:text-white transition-colors"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="w-px h-6 bg-[#1A1A1A]" />
          <div>
            <h1 className="text-white font-medium">Plan Revision Overlay</h1>
            <p className="text-xs text-[#718096]">
              {compareQuery.data?.documentName || "Loading..."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-6">
          {/* Page Navigation */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
              disabled={pageNumber <= 1}
              className="p-1 text-[#718096] hover:text-white disabled:opacity-50"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <span className="text-sm font-mono text-white min-w-[3ch] text-center">
              P{pageNumber}
            </span>
            <button
              onClick={() => setPageNumber((p) => p + 1)}
              className="p-1 text-[#718096] hover:text-white"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <VersionSelector
            documentId={documentId}
            versionA={versionA}
            versionB={versionB}
            onVersionAChange={setVersionA}
            onVersionBChange={setVersionB}
          />
        </div>
      </header>

      {/* Main Content Area */}
      <DiffViewport
        versionAUrl={verAUrl}
        versionBUrl={verBUrl}
        pageNumber={pageNumber}
        options={options}
        scale={scale}
        onStats={setStats}
      />

      {/* Footer Controls */}
      <DiffControls
        options={options}
        onOptionsChange={setOptions}
        stats={stats}
        scale={scale}
        onZoomIn={() => setScale((s) => Math.min(s + 0.5, 5))}
        onZoomOut={() => setScale((s) => Math.max(s - 0.5, 0.5))}
        onResetZoom={() => setScale(1)}
      />
    </div>
  );
}
