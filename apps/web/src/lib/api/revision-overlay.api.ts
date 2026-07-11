import { api } from "@/lib/api/core";
import type { VersionPair } from "@pillar/shared";

interface VersionListItem {
  id: string;
  versionNumber: number;
  fileName: string;
  createdAt: string;
}

export const revisionOverlayApi = {
  compare: (documentId: string, versionA: number, versionB: number) =>
    api.get<{ success: boolean; data: VersionPair }>(
      `/revision-overlay/documents/${documentId}/compare`,
      {
        params: { versionA, versionB },
      },
    ),
  listVersions: (documentId: string) =>
    api.get<{ success: boolean; data: VersionListItem[] }>(
      `/revision-overlay/documents/${documentId}/versions`,
    ),
};
