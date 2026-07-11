import { api } from "@/lib/api/core";

export interface LienWaiver {
  id: string;
  tenantId: string;
  projectId: string;
  vendorId?: string;
  type: "CONDITIONAL" | "UNCONDITIONAL";
  status: "DRAFT" | "PENDING_SIGNATURE" | "SIGNED";
  amount: number | string;
  documentUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export const lienWaiversApi = {
  list: (projectId: string) =>
    api.get<{ success: true; data: LienWaiver[] }>(
      `/projects/${projectId}/lien-waivers`,
    ),
};
