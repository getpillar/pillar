import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type LienWaiver, lienWaiversApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import {
  ArrowLeft,
  FileText,
  Download,
  Clock,
  CheckCircle,
  XCircle,
  Plus,
  Send,
  PenTool,
  ArrowRightLeft,
  X,
  AlertCircle,
} from "lucide-react";
import { formatCurrency, formatDate } from "@pillar/shared";
import { useLienWaivers } from "@/features/projects/hooks/useLienWaivers";

export function LienWaiversPage() {
  const { id: projectId, isLoading, waivers } = useLienWaivers();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [selectedWaiverForSign, setSelectedWaiverForSign] =
    useState<LienWaiver | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Form states
  const [signerName, setSignerName] = useState("");
  const [signerTitle, setSignerTitle] = useState("");
  const [signNotes, setSignNotes] = useState("");

  const [createType, setCreateType] = useState<"CONDITIONAL" | "UNCONDITIONAL">(
    "CONDITIONAL",
  );
  const [createAmount, setCreateAmount] = useState("");
  const [createVendorName, setCreateVendorName] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const invalidate = () => {
    if (projectId) {
      queryClient.invalidateQueries({
        queryKey: projectKeys.lienWaivers(projectId),
      });
    }
  };

  const requestSigMutation = useMutation({
    mutationFn: (id: string) => lienWaiversApi.requestSignature(id),
    onSuccess: invalidate,
  });

  const signMutation = useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: { signerName: string; signerTitle?: string; notes?: string };
    }) => lienWaiversApi.sign(id, data),
    onSuccess: () => {
      invalidate();
      setSelectedWaiverForSign(null);
      setSignerName("");
      setSignerTitle("");
      setSignNotes("");
    },
  });

  const convertMutation = useMutation({
    mutationFn: (id: string) => lienWaiversApi.convertToUnconditional(id),
    onSuccess: invalidate,
  });

  const createMutation = useMutation({
    mutationFn: (data: {
      projectId: string;
      type: "CONDITIONAL" | "UNCONDITIONAL";
      amount: number;
    }) => lienWaiversApi.create(data.projectId, data),
    onSuccess: () => {
      invalidate();
      setShowCreateModal(false);
      setCreateAmount("");
      setCreateVendorName("");
      setErrorMsg(null);
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      setErrorMsg(
        err.response?.data?.message || "Failed to create lien waiver",
      );
    },
  });

  const handleSignSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWaiverForSign || !signerName.trim()) return;
    signMutation.mutate({
      id: selectedWaiverForSign.id,
      data: {
        signerName,
        signerTitle: signerTitle.trim() || undefined,
        notes: signNotes.trim() || undefined,
      },
    });
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const numAmount = parseFloat(createAmount);
    if (!projectId || isNaN(numAmount) || numAmount <= 0) {
      setErrorMsg("Please provide a valid positive amount.");
      return;
    }

    createMutation.mutate({
      projectId,
      type: createType,
      amount: numAmount,
    });
  };

  const filteredWaivers = waivers.filter((w) => {
    if (statusFilter !== "ALL" && w.status !== statusFilter) return false;
    if (typeFilter !== "ALL" && w.type !== typeFilter) return false;
    return true;
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "SIGNED":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-950/40 text-emerald-400 border border-emerald-900/40">
            <CheckCircle className="w-3.5 h-3.5" />
            Signed
          </span>
        );
      case "PENDING_SIGNATURE":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-950/40 text-blue-400 border border-blue-900/40">
            <Clock className="w-3.5 h-3.5" />
            Pending Signature
          </span>
        );
      case "REJECTED":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-950/40 text-rose-400 border border-rose-900/40">
            <XCircle className="w-3.5 h-3.5" />
            Rejected
          </span>
        );
      case "DRAFT":
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-950/40 text-amber-400 border border-amber-900/40">
            <Clock className="w-3.5 h-3.5" />
            Draft / Queued
          </span>
        );
    }
  };

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-6">
      <Link
        to={`/projects/${projectId}`}
        className="inline-flex items-center gap-2 text-[#718096] hover:text-white mb-2 text-sm transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Project
      </Link>

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-1">
            Financial Compliance
          </p>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Lien Waiver Lifecycle
          </h1>
          <p className="text-sm text-[#718096] mt-1">
            Track, execute, sign, and progress Conditional & Unconditional Lien
            Waivers.
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#A68B5B] text-[#0A0A0A] text-xs font-semibold tracking-[0.1em] uppercase hover:bg-[#8A7048] transition-colors rounded shadow"
        >
          <Plus className="h-4 w-4" />
          Create Lien Waiver
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-[#1A1A1A] pb-4">
        <div className="flex items-center gap-2 flex-wrap">
          {["ALL", "PENDING_SIGNATURE", "SIGNED", "DRAFT", "REJECTED"].map(
            (s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  statusFilter === s
                    ? "bg-[#A68B5B]/20 text-[#A68B5B] border border-[#A68B5B]/30"
                    : "text-[#718096] hover:text-white bg-[#111111] border border-[#1A1A1A]"
                }`}
              >
                {s === "ALL" ? "All Statuses" : s.replace("_", " ")}
              </button>
            ),
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-[#718096] uppercase">Type:</span>
          {["ALL", "CONDITIONAL", "UNCONDITIONAL"].map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                typeFilter === t
                  ? "bg-white/10 text-white border border-white/20"
                  : "text-[#718096] hover:text-white"
              }`}
            >
              {t === "ALL" ? "All" : t}
            </button>
          ))}
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-[#111111] rounded border border-[#1A1A1A] overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-[#718096]">
            Loading lien waivers...
          </div>
        ) : filteredWaivers.length === 0 ? (
          <div className="p-16 text-center">
            <FileText className="h-12 w-12 text-[#3A3A3A] mx-auto mb-4" />
            <h3 className="text-lg font-medium text-white mb-2">
              No Lien Waivers Found
            </h3>
            <p className="text-sm text-[#718096] max-w-md mx-auto">
              Conditional waivers are created on Payment Application or Purchase
              Order approval. Unconditional waivers are created upon Check Run
              settlement.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#1A1A1A]">
              <thead className="bg-[#0A0A0A]">
                <tr>
                  <th className="px-6 py-3.5 text-left text-xs font-medium text-[#718096] uppercase tracking-wider">
                    Waiver
                  </th>
                  <th className="px-6 py-3.5 text-left text-xs font-medium text-[#718096] uppercase tracking-wider">
                    Type
                  </th>
                  <th className="px-6 py-3.5 text-left text-xs font-medium text-[#718096] uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3.5 text-left text-xs font-medium text-[#718096] uppercase tracking-wider">
                    Amount
                  </th>
                  <th className="px-6 py-3.5 text-left text-xs font-medium text-[#718096] uppercase tracking-wider">
                    Created
                  </th>
                  <th className="px-6 py-3.5 text-right text-xs font-medium text-[#718096] uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-[#111111] divide-y divide-[#1A1A1A]">
                {filteredWaivers.map((waiver: LienWaiver) => (
                  <tr
                    key={waiver.id}
                    className="hover:bg-[#151515] transition-colors"
                  >
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <FileText className="h-5 w-5 text-[#A68B5B] mr-3" />
                        <div>
                          <div className="text-sm font-medium text-white">
                            #{waiver.id.slice(0, 8)}
                          </div>
                          {waiver.vendor?.name && (
                            <div className="text-xs text-[#718096]">
                              {waiver.vendor.name}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                          waiver.type === "CONDITIONAL"
                            ? "bg-amber-950/20 text-amber-400 border-amber-900/30"
                            : "bg-indigo-950/20 text-indigo-400 border-indigo-900/30"
                        }`}
                      >
                        {waiver.type}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {getStatusBadge(waiver.status)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-white font-medium">
                      {formatCurrency(Number(waiver.amount))}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-[#718096]">
                      {formatDate(waiver.createdAt)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-xs font-medium space-x-2">
                      {waiver.documentUrl ? (
                        <a
                          href={waiver.documentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#A68B5B] hover:text-[#C4A978] inline-flex items-center gap-1 transition-colors px-2 py-1 bg-[#1A1A1A] rounded"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </a>
                      ) : (
                        <span className="text-[#4A5568] text-xs">
                          Generating PDF...
                        </span>
                      )}

                      {waiver.status === "DRAFT" && (
                        <button
                          onClick={() => requestSigMutation.mutate(waiver.id)}
                          disabled={requestSigMutation.isPending}
                          className="text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 transition-colors px-2 py-1 bg-blue-950/30 border border-blue-900/40 rounded"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Request Signature
                        </button>
                      )}

                      {waiver.status === "PENDING_SIGNATURE" && (
                        <button
                          onClick={() => setSelectedWaiverForSign(waiver)}
                          className="text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 transition-colors px-2 py-1 bg-emerald-950/30 border border-emerald-900/40 rounded"
                        >
                          <PenTool className="w-3.5 h-3.5" />
                          Record Signature
                        </button>
                      )}

                      {waiver.type === "CONDITIONAL" && (
                        <button
                          onClick={() => convertMutation.mutate(waiver.id)}
                          disabled={convertMutation.isPending}
                          title="Progress to Unconditional Waiver"
                          className="text-[#E1E1E1] hover:text-white inline-flex items-center gap-1 transition-colors px-2 py-1 bg-[#222] border border-[#333] rounded"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5 text-[#A68B5B]" />
                          Unconditional
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Signature Modal */}
      {selectedWaiverForSign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in-80">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#1A1A1A] pb-3">
              <div>
                <p className="text-xs text-[#A68B5B] uppercase tracking-wider">
                  Execute Waiver
                </p>
                <h2 className="text-lg font-bold text-white">
                  Record Signature
                </h2>
              </div>
              <button
                onClick={() => setSelectedWaiverForSign(null)}
                className="text-[#718096] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-[#718096]">
              Recording signature for waiver #
              {selectedWaiverForSign.id.slice(0, 8)} (
              {formatCurrency(Number(selectedWaiverForSign.amount))})
            </p>

            <form onSubmit={handleSignSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#A0AEC0] uppercase mb-1">
                  Signer Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. John Contractor"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  className="w-full bg-[#111111] border border-[#222222] rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#A68B5B]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A0AEC0] uppercase mb-1">
                  Signer Title / Role
                </label>
                <input
                  type="text"
                  placeholder="e.g. Authorized Representative, Vice President"
                  value={signerTitle}
                  onChange={(e) => setSignerTitle(e.target.value)}
                  className="w-full bg-[#111111] border border-[#222222] rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#A68B5B]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A0AEC0] uppercase mb-1">
                  Signature Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="Additional verification notes (optional)"
                  value={signNotes}
                  onChange={(e) => setSignNotes(e.target.value)}
                  className="w-full bg-[#111111] border border-[#222222] rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#A68B5B]"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedWaiverForSign(null)}
                  className="px-4 py-2 text-xs text-[#718096] hover:text-white rounded"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={signMutation.isPending}
                  className="px-4 py-2 bg-[#A68B5B] text-[#0A0A0A] text-xs font-semibold tracking-wider uppercase rounded hover:bg-[#8A7048] transition-colors"
                >
                  {signMutation.isPending
                    ? "Recording..."
                    : "Confirm Signature"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Lien Waiver Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in-80">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#1A1A1A] pb-3">
              <div>
                <p className="text-xs text-[#A68B5B] uppercase tracking-wider">
                  New Compliance Document
                </p>
                <h2 className="text-lg font-bold text-white">
                  Create Lien Waiver
                </h2>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-[#718096] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="flex items-center gap-2 p-3 bg-rose-950/40 border border-rose-900/50 rounded text-xs text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#A0AEC0] uppercase mb-1">
                  Waiver Type *
                </label>
                <select
                  value={createType}
                  onChange={(e) =>
                    setCreateType(
                      e.target.value as "CONDITIONAL" | "UNCONDITIONAL",
                    )
                  }
                  className="w-full bg-[#111111] border border-[#222222] rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#A68B5B]"
                >
                  <option value="CONDITIONAL">
                    Conditional (Pending Payment)
                  </option>
                  <option value="UNCONDITIONAL">
                    Unconditional (Payment Cleared)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A0AEC0] uppercase mb-1">
                  Release Amount ($ USD) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="e.g. 15000.00"
                  value={createAmount}
                  onChange={(e) => setCreateAmount(e.target.value)}
                  className="w-full bg-[#111111] border border-[#222222] rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#A68B5B]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A0AEC0] uppercase mb-1">
                  Vendor / Subcontractor Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Apex Electrical Services"
                  value={createVendorName}
                  onChange={(e) => setCreateVendorName(e.target.value)}
                  className="w-full bg-[#111111] border border-[#222222] rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#A68B5B]"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs text-[#718096] hover:text-white rounded"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="px-4 py-2 bg-[#A68B5B] text-[#0A0A0A] text-xs font-semibold tracking-wider uppercase rounded hover:bg-[#8A7048] transition-colors"
                >
                  {createMutation.isPending
                    ? "Generating..."
                    : "Generate Waiver"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
