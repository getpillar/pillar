import { useState, useEffect } from "react";
import { useParams, useSearchParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { revisionOverlayApi } from "@/lib/api";
import { VersionSelector } from "../components/VersionSelector";
import { DiffControls } from "../components/DiffControls";
import { DiffViewport } from "../components/DiffViewport";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import type { DiffOptions } from "@pillar/shared";

interface DiffStats {
  totalPixels: number;
  changedPixels: number;
  addedPixels: number;
  removedPixels: number;
  changePercent: number;
}

export default function RevisionOverlayPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams] = useSearchParams();
  const documentId = searchParams.get("documentId");
  const navigate = useNavigate();

  const [versionA, setVersionA] = useState<number | null>(null);
  const [versionB, setVersionB] = useState<number | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale] = useState(1);
  const [stats, setStats] = useState<DiffStats | null>(null);

  const [options, setOptions] = useState<DiffOptions>({
    renderDpi: 150,
    colorThreshold: 30,
    additionColor: "rgba(60, 180, 100, 0.5)",
    deletionColor: "rgba(220, 60, 60, 0.5)",
    showAdditions: true,
    showDeletions: true,
  });

  const compareQuery = useQuery({
    queryKey: ["revision-compare", documentId, versionA, versionB],
    queryFn: () =>
      revisionOverlayApi
        .compare(documentId!, versionA!, versionB!)
        .then((r) => r.data.data),
    enabled: !!documentId && !!versionA && !!versionB,
  });

  // Fetch initial versions if none selected
  const versionsQuery = useQuery({
    queryKey: ["document-versions", documentId],
    queryFn: () =>
      revisionOverlayApi.listVersions(documentId!).then((r) => r.data.data),
    enabled: !!documentId && !versionA && !versionB,
  });

  useEffect(() => {
    if (
      versionsQuery.data &&
      versionsQuery.data.length >= 2 &&
      !versionA &&
      !versionB
    ) {
      // Auto-select the two most recent versions
      setVersionB(versionsQuery.data[0].versionNumber);
      setVersionA(versionsQuery.data[1].versionNumber);
    }
  }, [versionsQuery.data, versionA, versionB]);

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

  // Get URLs - using the mock storage paths for this implementation
  // In a real implementation these would be presigned URLs or API endpoints
  const verAUrl = compareQuery.data?.versionA.storagePath
    ? `/api/v1/files/${compareQuery.data.versionA.storagePath}`
    : null;
  const verBUrl = compareQuery.data?.versionB.storagePath
    ? `/api/v1/files/${compareQuery.data.versionB.storagePath}`
    : null;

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
