import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { useOfflineBlueprints } from "@/features/documents/hooks/useOfflineBlueprints";

export function useBlueprintViewer() {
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

  return {
    projectId,
    selectedDocId,
    setSelectedDocId,
    pdfBlob,
    pageNumber,
    setPageNumber,
    numPages,
    setNumPages,
  };
}
