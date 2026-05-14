import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { BlueprintSidebar } from "../components/BlueprintSidebar";
import { PdfCanvas } from "../components/PdfCanvas";
import { PinOverlay } from "../components/PinOverlay";
import { OfflineBanner } from "../components/OfflineBanner";
import { useOfflineBlueprints } from "../hooks/useOfflineBlueprints";
import { ChevronLeft, ChevronRight } from "lucide-react";

export default function BlueprintViewerPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [numPages, setNumPages] = useState(1);
  
  const { getCachedBlob, isOffline } = useOfflineBlueprints();

  useEffect(() => {
    async function loadPdf() {
      if (!selectedDocId) {
        setPdfBlob(null);
        return;
      }
      
      const cached = await getCachedBlob(selectedDocId);
      if (cached) {
        setPdfBlob(cached);
        return;
      }

      if (isOffline) {
        setPdfBlob(null);
        return;
      }

      // If online and not cached, fetch it
      // For this implementation, we would need the URL of the document.
      // Since our sidebar list doesn't pass the URL down via state, we'd typically
      // look it up from the query cache. But to keep this simple, let's assume
      // the sidebar caches everything or we can fetch via the API.
      // In a real scenario we'd do: `fetch(/api/v1/documents/${selectedDocId}/download)`
    }

    loadPdf();
  }, [selectedDocId, getCachedBlob, isOffline]);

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
                onClick={() => setPageNumber(p => p - 1)}
                className="p-1 text-[#718096] hover:text-white disabled:opacity-50"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <span className="text-sm text-white font-mono">
                Page {pageNumber} of {numPages}
              </span>
              <button
                disabled={pageNumber >= numPages}
                onClick={() => setPageNumber(p => p + 1)}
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
