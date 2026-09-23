import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { auditApi } from "@/lib/api/audit.api";
import {
  ShieldCheck,
  Download,
  Filter,
  Clock,
  User,
  Eye,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { RecordAuditHistoryModal } from "@/components/ui/RecordAuditHistoryModal";
import type { SystemAuditLogItem, AuditAction } from "@pillar/shared";
import { toast } from "sonner";

export function AuditLogsPage() {
  const [modelFilter, setModelFilter] = useState("");
  const [actionFilter, setActionFilter] = useState<AuditAction | "">("");
  const [page, setPage] = useState(1);

  const [selectedRecord, setSelectedRecord] = useState<{
    model: string;
    recordId: string;
  } | null>(null);

  const parsedAction = actionFilter ? (actionFilter as AuditAction) : undefined;

  const { data, isLoading } = useQuery({
    queryKey: ["system-audit-logs", modelFilter, actionFilter, page],
    queryFn: () =>
      auditApi.list({
        model: modelFilter || undefined,
        action: parsedAction,
        page,
        limit: 20,
      }),
  });

  const logs: SystemAuditLogItem[] = data?.data?.data?.items ?? [];
  const pagination = data?.data?.data?.pagination ?? {
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  };

  const handleExportCsv = async () => {
    try {
      const res = await auditApi.exportCsv({
        model: modelFilter || undefined,
        action: parsedAction,
        page: 1,
        limit: 1000,
      });

      const blob = new Blob([res.data], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `compliance_audit_logs_${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast.success("Audit log CSV exported successfully");
    } catch {
      toast.error("Failed to export audit log CSV");
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#111111] p-6 border border-[#1A1A1A] rounded-xl shadow-xl">
        <div>
          <div className="flex items-center gap-2 text-[#A68B5B] text-xs font-bold uppercase tracking-widest mb-1">
            <ShieldCheck className="h-4 w-4" /> Compliance & Audit Controls
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            System Audit Trail Logs
          </h1>
          <p className="text-xs text-[#718096] mt-1">
            Universal transactional change history for legal compliance and
            disputes.
          </p>
        </div>

        <button
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#A68B5B] hover:bg-[#8A7048] text-[#0A0A0A] font-bold text-xs rounded transition-colors uppercase tracking-wider shrink-0"
        >
          <Download className="h-4 w-4" /> Export CSV Compliance Report
        </button>
      </div>

      {/* Filter Bar */}
      <div className="p-4 bg-[#111111] border border-[#1A1A1A] rounded-xl flex flex-wrap gap-4 items-center justify-between">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-xs text-[#718096]">
            <Filter className="h-3.5 w-3.5" />
            <span className="uppercase font-semibold">Filter Logs:</span>
          </div>

          <select
            value={modelFilter}
            onChange={(e) => {
              setModelFilter(e.target.value);
              setPage(1);
            }}
            className="p-2 bg-[#0A0A0A] border border-[#1A1A1A] text-white text-xs rounded focus:border-[#A68B5B] focus:outline-none"
          >
            <option value="">All Models (Project, Task, RFI...)</option>
            <option value="Project">Project</option>
            <option value="Task">Task</option>
            <option value="Submittal">Submittal</option>
            <option value="RFI">RFI</option>
            <option value="ChangeOrder">ChangeOrder</option>
            <option value="PurchaseOrder">PurchaseOrder</option>
            <option value="PaymentApplication">PaymentApplication</option>
            <option value="Permit">Permit</option>
          </select>

          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value as AuditAction | "");
              setPage(1);
            }}
            className="p-2 bg-[#0A0A0A] border border-[#1A1A1A] text-white text-xs rounded focus:border-[#A68B5B] focus:outline-none"
          >
            <option value="">All Actions (Create, Update, Delete)</option>
            <option value="create">Create</option>
            <option value="update">Update</option>
            <option value="delete">Delete</option>
          </select>
        </div>

        <div className="text-xs text-[#718096]">
          Total Entries:{" "}
          <span className="font-bold text-white">{pagination.total}</span>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="bg-[#111111] border border-[#1A1A1A] rounded-xl overflow-hidden shadow-xl">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-64 text-[#718096]">
            <Clock className="h-8 w-8 animate-spin text-[#A68B5B] mb-3" />
            <p className="text-sm">Loading system audit trail...</p>
          </div>
        ) : logs.length === 0 ? (
          <div className="py-16 text-center text-[#718096]">
            No system audit logs found matching the filter criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-white">
              <thead className="bg-[#0A0A0A] text-[#718096] uppercase border-b border-[#1A1A1A]">
                <tr>
                  <th className="p-4 font-semibold">Timestamp</th>
                  <th className="p-4 font-semibold">Action</th>
                  <th className="p-4 font-semibold">Model</th>
                  <th className="p-4 font-semibold">Record ID</th>
                  <th className="p-4 font-semibold">User</th>
                  <th className="p-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1A1A]">
                {logs.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-[#1A1A1A]/40 transition-colors"
                  >
                    <td className="p-4 font-mono text-[#718096]">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="p-4">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded ${
                          log.action === "create"
                            ? "bg-green-950/60 text-green-400 border border-green-800/40"
                            : log.action === "update"
                              ? "bg-blue-950/60 text-blue-400 border border-blue-800/40"
                              : "bg-red-950/60 text-red-400 border border-red-800/40"
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="p-4 font-semibold text-[#A68B5B]">
                      {log.model}
                    </td>
                    <td className="p-4 font-mono text-[#718096] truncate max-w-[140px]">
                      {log.recordId}
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <User className="h-3.5 w-3.5 text-[#4A5568]" />
                        <span>
                          {log.user?.name || log.user?.email || "System/API"}
                        </span>
                      </div>
                    </td>
                    <td className="p-4 text-right">
                      <button
                        onClick={() =>
                          setSelectedRecord({
                            model: log.model,
                            recordId: log.recordId,
                          })
                        }
                        className="px-2.5 py-1 bg-[#0A0A0A] hover:bg-[#1A1A1A] border border-[#2A2A2A] text-xs text-white rounded inline-flex items-center gap-1 transition-colors"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#A68B5B]" />
                        Diff History
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        <div className="p-4 bg-[#0A0A0A] border-t border-[#1A1A1A] flex items-center justify-between">
          <span className="text-xs text-[#718096]">
            Page {pagination.page} of {pagination.totalPages}
          </span>

          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="p-1.5 bg-[#111] border border-[#1A1A1A] rounded disabled:opacity-40 text-white hover:bg-[#1A1A1A]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="p-1.5 bg-[#111] border border-[#1A1A1A] rounded disabled:opacity-40 text-white hover:bg-[#1A1A1A]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {selectedRecord && (
        <RecordAuditHistoryModal
          isOpen={!!selectedRecord}
          onClose={() => setSelectedRecord(null)}
          model={selectedRecord.model}
          recordId={selectedRecord.recordId}
        />
      )}
    </div>
  );
}
