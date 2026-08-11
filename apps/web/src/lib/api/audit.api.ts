import { api } from "@/lib/api/core";
import type { GetAuditLogsQuery } from "@pillar/shared";

export const auditApi = {
  list: (query?: GetAuditLogsQuery) =>
    api.get("/audit-logs", { params: query }),
  getRecordHistory: (model: string, recordId: string) =>
    api.get(`/audit-logs/records/${model}/${recordId}`),
  exportCsv: (query?: GetAuditLogsQuery) =>
    api.get("/audit-logs/export", {
      params: query,
      responseType: "blob",
    }),
};
