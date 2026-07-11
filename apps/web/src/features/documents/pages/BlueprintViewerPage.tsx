import { BlueprintSidebar } from "@/features/documents/components/BlueprintSidebar";
import { PdfCanvas } from "@/features/documents/components/PdfCanvas";
import { PinOverlay } from "@/features/documents/components/PinOverlay";
import { OfflineBanner } from "@/features/documents/components/OfflineBanner";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useBlueprintViewer } from "@/features/documents/hooks/useBlueprintViewer";

export default function BlueprintViewerPage() {
  const {
    projectId,
    selectedDocId,
    setSelectedDocId,
    pdfBlob,
    pageNumber,
    setPageNumber,
    numPages,
    setNumPages,
  } = useBlueprintViewer();

  if (!projectId) return null;

  return (
    <div className="flex flex-col h-screen bg-[#0A0A0A] overflow-hidden">
      <OfflineBanner />

      <div className="flex flex-1 overflow-hidden">
        <BlueprintSidebar
          projectId={projectId}
          selectedDocId={selectedDocId}
          onSelectDoc={(id) => {
            setSelectedDocId(id);
            setPageNumber(1);
          }}
        />

        <div className="flex-1 relative flex flex-col">
          <div className="flex-1 relative overflow-hidden bg-[#111111]">
            <PdfCanvas
              blob={pdfBlob}
              pageNumber={pageNumber}
              onNumPages={setNumPages}
              scale={1}
            />
            {selectedDocId && pdfBlob && (
              <PinOverlay
                documentVersionId={selectedDocId}
                pageNumber={pageNumber}
              />
            )}
          </div>

          {/* Pagination Footer */}
          {selectedDocId && pdfBlob && (
            <div className="h-12 bg-[#0A0A0A] border-t border-[#1A1A1A] flex items-center justify-center gap-4 px-4 z-10">
              <button
                disabled={pageNumber <= 1}
                onClick={() => setPageNumber((p) => p - 1)}
                className="p-1 text-[#718096] hover:text-white disabled:opacity-50"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <span className="text-sm text-white font-mono">
                Page {pageNumber} of {numPages}
              </span>
              <button
                disabled={pageNumber >= numPages}
                onClick={() => setPageNumber((p) => p + 1)}
                className="p-1 text-[#718096] hover:text-white disabled:opacity-50"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
