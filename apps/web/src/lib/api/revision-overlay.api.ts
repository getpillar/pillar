import { api } from "./core";
import type { VersionPair } from "@buildtrack/shared";

export const revisionOverlayApi = {
  compare: (documentId: string, versionA: number, versionB: number) =>
    api.get<{ success: boolean; data: VersionPair }>(`/revision-overlay/documents/${documentId}/compare`, {
      params: { versionA, versionB },
    }),
  listVersions: (documentId: string) =>
    api.get<{ success: boolean; data: any[] }>(`/revision-overlay/documents/${documentId}/versions`),
};
