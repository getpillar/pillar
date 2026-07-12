import { useState, useEffect } from "react";
import { useParams, useSearchParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { revisionOverlayApi } from "@/lib/api";
import { documentKeys } from "@/lib/query-keys";
import type { DiffOptions } from "@pillar/shared";

export interface DiffStats {
  totalPixels: number;
  changedPixels: number;
  addedPixels: number;
  removedPixels: number;
  changePercent: number;
}

export function useRevisionOverlay() {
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
    queryKey: documentKeys.revisionCompare(documentId!, versionA!, versionB!),
    queryFn: () =>
      revisionOverlayApi
        .compare(documentId!, versionA!, versionB!)
        .then((r) => r.data.data),
    enabled: !!documentId && !!versionA && !!versionB,
  });

  // Fetch initial versions if none selected
  const versionsQuery = useQuery({
    queryKey: documentKeys.versions(documentId!),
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

  // Get URLs - using the mock storage paths for this implementation
  // In a real implementation these would be presigned URLs or API endpoints
  const verAUrl = compareQuery.data?.versionA.storagePath
    ? `/api/v1/files/${compareQuery.data.versionA.storagePath}`
    : null;
  const verBUrl = compareQuery.data?.versionB.storagePath
    ? `/api/v1/files/${compareQuery.data.versionB.storagePath}`
    : null;

  return {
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
  };
}
