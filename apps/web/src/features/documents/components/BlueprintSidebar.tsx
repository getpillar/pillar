import { useQuery } from "@tanstack/react-query";
import { blueprintsApi } from "@/lib/api";
import { documentKeys } from "@/lib/query-keys";
import { DownloadCloud, CheckCircle2, FileText } from "lucide-react";
import { useOfflineBlueprints } from "@/features/documents/hooks/useOfflineBlueprints";
import type { BlueprintCacheEntry } from "@pillar/shared";

interface BlueprintSidebarProps {
  projectId: string;
  selectedDocId: string | null;
  onSelectDoc: (id: string) => void;
}

export function BlueprintSidebar({
  projectId,
  selectedDocId,
  onSelectDoc,
}: BlueprintSidebarProps) {
  const {
    isOffline,
    cachedEntries,
    isCached,
    cacheBlueprint,
    totalCacheBytes,
  } = useOfflineBlueprints();

  const query = useQuery({
    queryKey: documentKeys.blueprints(projectId!),
    queryFn: () =>
      blueprintsApi.listApproved(projectId).then((r) => r.data.data),
    enabled: !isOffline,
  });

  const docsToDisplay: BlueprintCacheEntry[] = isOffline
    ? cachedEntries.filter((e) => e.projectId === projectId)
    : query.data || [];

  const handleCache = async (e: React.MouseEvent, doc: BlueprintCacheEntry) => {
    e.stopPropagation();
    if (!doc.storagePath) return;

    // In a real app we'd construct the full URL, assuming storagePath is a full URL or relative to an endpoint
    const fileUrl = doc.storagePath.startsWith("http")
      ? doc.storagePath
      : `/api/v1/files/${doc.storagePath}`;
    await cacheBlueprint(doc, fileUrl);
  };

  return (
    <div className="w-80 bg-[#0A0A0A] border-r border-[#1A1A1A] flex flex-col h-full">
      <div className="p-4 border-b border-[#1A1A1A]">
        <h2 className="text-white font-medium text-sm uppercase tracking-wider">
          Approved Plan Sets
        </h2>
        <p className="text-xs text-[#718096] mt-1">
          {docsToDisplay.length} sheets available
        </p>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[#1A1A1A]">
        {query.isLoading && !isOffline ? (
          <div className="p-8 text-center">
            <div className="w-5 h-5 border border-[#A68B5B] border-t-transparent animate-spin mx-auto" />
          </div>
        ) : docsToDisplay.length === 0 ? (
          <div className="p-6 text-center text-sm text-[#4A5568]">
            {isOffline
              ? "No blueprints cached for offline viewing."
              : "No approved blueprints found."}
          </div>
        ) : (
          docsToDisplay.map((doc) => {
            const cached = isCached(doc.documentVersionId);
            return (
              <button
                key={doc.documentVersionId}
                onClick={() => onSelectDoc(doc.documentVersionId)}
                className={`w-full text-left p-4 hover:bg-[#111111]/[0.02] transition-colors ${
                  selectedDocId === doc.documentVersionId
                    ? "bg-[#A68B5B]/5 border-l-2 border-[#A68B5B]"
                    : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 min-w-0">
                    <FileText
                      className="h-4 w-4 text-[#4A5568] shrink-0 mt-0.5"
                      strokeWidth={1.5}
                    />
                    <div className="min-w-0">
                      <p className="text-sm text-white truncate">
                        {doc.fileName}
                      </p>
                      <p className="text-[10px] text-[#A68B5B] mt-0.5 uppercase tracking-widest font-mono">
                        v{doc.versionNumber}
                      </p>
                    </div>
                  </div>

                  {!isOffline && (
                    <button
                      onClick={(e) => handleCache(e, doc)}
                      disabled={cached}
                      title={
                        cached ? "Available offline" : "Download for offline"
                      }
                      className={`shrink-0 p-1.5 rounded transition-colors ${
                        cached
                          ? "text-[#4A9079]"
                          : "text-[#4A5568] hover:text-white hover:bg-[#111111]/5"
                      }`}
                    >
                      {cached ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <DownloadCloud className="h-4 w-4" />
                      )}
                    </button>
                  )}
                  {isOffline && cached && (
                    <CheckCircle2 className="h-4 w-4 text-[#4A9079] shrink-0" />
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="p-3 bg-[#111111] border-t border-[#1A1A1A] text-[10px] text-[#4A5568] flex justify-between uppercase tracking-wider">
        <span>Storage Used</span>
        <span>{(totalCacheBytes / (1024 * 1024)).toFixed(1)} MB</span>
      </div>
    </div>
  );
}
