import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { documentApi, documentVersionApi } from "@/lib/api";
import {
  Search,
  Plus,
  X,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Lock,
  Unlock,
  FileText,
  Shield,
  Trash2,
  Send,
  Layers,
} from "lucide-react";
import { PageHeader, EmptyState, StatusBadge } from "@/components/ui";
import type { StatusVariant } from "@/components/ui/StatusBadge";

const APPROVAL_STATUS_VARIANT: Record<string, StatusVariant> = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
  revise: "warning",
};

const REVIEWER_ROLES = [
  "architect",
  "engineer",
  "owner",
  "pm",
  "consultant",
] as const;

interface DocRow {
  id: string;
  name: string;
  type: string;
  version: number;
  lockedById?: string | null;
  lockedAt?: string | null;
  lockedBy?: { id: string; name: string } | null;
}

interface VersionRow {
  id: string;
  versionNumber: number;
  fileName: string;
  changeNotes?: string | null;
  annotations?: unknown[];
  sizeBytes?: number | null;
  mimeType?: string | null;
  createdAt: string;
  uploader?: { id: string; name: string; avatarUrl?: string | null } | null;
}

interface ApprovalRow {
  id: string;
  versionNumber: number;
  status: string;
  reviewerRole?: string | null;
  comments?: string | null;
  stampLabel?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  reviewer?: { id: string; name: string } | null;
  requester?: { id: string; name: string } | null;
}

export function DocumentVersionsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const qc = useQueryClient();
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [showCreateVersion, setShowCreateVersion] = useState(false);
  const [showRequestApproval, setShowRequestApproval] = useState(false);
  const [versionForm, setVersionForm] = useState({
    fileName: "",
    changeNotes: "",
  });
  const [approvalForm, setApprovalForm] = useState({
    versionNumber: 1,
    reviewerRole: "",
  });

  const docsQuery = useQuery({
    queryKey: ["docs-for-versions", projectId],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: () => documentApi.list(projectId!).then((r: any) => r.data),
    enabled: !!projectId,
  });

  const versionsQuery = useQuery({
    queryKey: ["doc-versions", selectedDocId],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: () =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      documentVersionApi.listVersions(selectedDocId!).then((r: any) => r.data),
    enabled: !!selectedDocId,
  });

  const approvalsQuery = useQuery({
    queryKey: ["doc-approvals", selectedDocId],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: () =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      documentVersionApi.listApprovals(selectedDocId!).then((r: any) => r.data),
    enabled: !!selectedDocId,
  });

  const checkoutMut = useMutation({
    mutationFn: (docId: string) => documentVersionApi.checkout(docId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["docs-for-versions", projectId] });
    },
  });

  const checkinMut = useMutation({
    mutationFn: (docId: string) => documentVersionApi.checkin(docId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["docs-for-versions", projectId] });
    },
  });

  const createVersionMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      documentVersionApi.createVersion(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doc-versions", selectedDocId] });
      qc.invalidateQueries({ queryKey: ["docs-for-versions", projectId] });
      setShowCreateVersion(false);
      setVersionForm({ fileName: "", changeNotes: "" });
    },
  });

  const createApprovalMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      documentVersionApi.createApproval(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doc-approvals", selectedDocId] });
      setShowRequestApproval(false);
      setApprovalForm({ versionNumber: 1, reviewerRole: "" });
    },
  });

  const updateApprovalMut = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Record<string, unknown>;
    }) => documentVersionApi.updateApproval(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doc-approvals", selectedDocId] });
    },
  });

  const deleteVersionMut = useMutation({
    mutationFn: (id: string) => documentVersionApi.deleteVersion(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doc-versions", selectedDocId] });
    },
  });

  const allDocs: DocRow[] = (docsQuery.data?.data ?? []).filter(
    (d: DocRow) => d.type !== "folder",
  );
  const docs = searchTerm.trim()
    ? allDocs.filter((d) =>
        d.name.toLowerCase().includes(searchTerm.toLowerCase()),
      )
    : allDocs;
  const selectedDoc = allDocs.find((d) => d.id === selectedDocId);
  const versions: VersionRow[] = versionsQuery.data?.data ?? [];
  const approvals: ApprovalRow[] = approvalsQuery.data?.data ?? [];

  const formatLabel = (s: string) => s.replace(/_/g, " ");

  if (docsQuery.isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border border-[#A68B5B] border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <Link
          to={`/projects/${projectId}`}
          className="inline-flex items-center gap-2 text-sm text-[#718096] hover:text-[#A68B5B] transition-colors mb-4"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Project
        </Link>
      </div>

      <PageHeader
        label="Document Management"
        title="Version Control & Approvals"
        description="Check out documents, upload new revisions, and manage approval workflows."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Document List */}
        <div className="lg:col-span-1 bg-[#0A0A0A] border border-[#1A1A1A] overflow-hidden">
          <div className="p-4 border-b border-[#1A1A1A]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A5568]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search documents..."
                className="w-full pl-9 pr-4 py-2 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
              />
            </div>
          </div>
          <div className="divide-y divide-[#1A1A1A] max-h-[65vh] overflow-y-auto">
            {docs.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#4A5568]">
                No documents found
              </div>
            ) : (
              docs.map((d) => (
                <button
                  key={d.id}
                  onClick={() => setSelectedDocId(d.id)}
                  className={`w-full text-left p-4 hover:bg-[#111111]/[0.02] transition-colors ${selectedDocId === d.id ? "bg-[#A68B5B]/5 border-l-2 border-[#A68B5B]" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText
                        className="h-4 w-4 text-[#4A5568] shrink-0"
                        strokeWidth={1.5}
                      />
                      <div className="min-w-0">
                        <p className="text-sm text-white truncate">{d.name}</p>
                        <p className="text-[10px] text-[#4A5568] mt-0.5">
                          v{d.version} · {formatLabel(d.type)}
                        </p>
                      </div>
                    </div>
                    {d.lockedById && (
                      <div
                        className="shrink-0 ml-2"
                        title={`Locked by ${d.lockedBy?.name ?? "user"}`}
                      >
                        <Lock className="h-3.5 w-3.5 text-[#D4796E]" />
                      </div>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right: Version & Approval Detail */}
        <div className="lg:col-span-2 space-y-6">
          {!selectedDoc ? (
            <div className="bg-[#0A0A0A] border border-[#1A1A1A]">
              <EmptyState
                icon={
                  <FileText
                    className="h-6 w-6 text-[#4A5568]"
                    strokeWidth={1.5}
                  />
                }
                title="Select a document"
                description="Choose a document from the list to view its version history and approvals."
              />
            </div>
          ) : (
            <>
              {/* Lock Controls */}
              <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-white font-medium">
                      {selectedDoc.name}
                    </h2>
                    <p className="text-xs text-[#4A5568] mt-1">
                      Current version: v{selectedDoc.version}
                      {selectedDoc.lockedById && (
                        <>
                          {" "}
                          ·{" "}
                          <span className="text-[#D4796E]">
                            Locked by {selectedDoc.lockedBy?.name ?? "user"}{" "}
                            since{" "}
                            {selectedDoc.lockedAt
                              ? new Date(selectedDoc.lockedAt).toLocaleString()
                              : "—"}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {!selectedDoc.lockedById ? (
                      <button
                        onClick={() => checkoutMut.mutate(selectedDoc.id)}
                        disabled={checkoutMut.isPending}
                        className="flex items-center gap-2 px-4 py-2 border border-[#A68B5B] text-[#A68B5B] text-xs uppercase tracking-wider hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-300 disabled:opacity-50"
                      >
                        <Lock className="h-3.5 w-3.5" /> Check Out
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => checkinMut.mutate(selectedDoc.id)}
                          disabled={checkinMut.isPending}
                          className="flex items-center gap-2 px-4 py-2 border border-[#1A1A1A] text-[#718096] text-xs uppercase tracking-wider hover:text-white hover:border-[#2A2A2A] transition-colors disabled:opacity-50"
                        >
                          <Unlock className="h-3.5 w-3.5" /> Release Lock
                        </button>
                        <button
                          onClick={() => {
                            setVersionForm({
                              fileName: selectedDoc.name,
                              changeNotes: "",
                            });
                            setShowCreateVersion(true);
                          }}
                          className="flex items-center gap-2 px-4 py-2 bg-[#A68B5B] text-[#0A0A0A] text-xs uppercase tracking-wider hover:bg-[#B89C6C] transition-colors"
                        >
                          <Plus className="h-3.5 w-3.5" /> Check In New Version
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Version History */}
              <div className="bg-[#0A0A0A] border border-[#1A1A1A]">
                <div className="flex items-center justify-between p-5 border-b border-[#1A1A1A]">
                  <h3 className="text-sm text-white font-medium">
                    Version History
                  </h3>
                  <div className="flex gap-2">
                    <Link
                      to={`/projects/${projectId}/revision-overlay?documentId=${selectedDocId}`}
                      className="flex items-center gap-2 px-3 py-1.5 text-[10px] uppercase tracking-wider border border-[#1A1A1A] text-[#718096] hover:text-[#A68B5B] hover:border-[#A68B5B]/40 transition-colors"
                    >
                      <Layers className="h-3 w-3" /> Compare Revisions
                    </Link>
                    <button
                      onClick={() => setShowRequestApproval(true)}
                      className="flex items-center gap-2 px-3 py-1.5 text-[10px] uppercase tracking-wider bg-[#111111] border border-[#1A1A1A] text-white hover:border-[#A68B5B] transition-colors"
                    >
                      <Shield className="h-3 w-3" /> Request Approval
                    </button>
                  </div>
                </div>
                {versionsQuery.isLoading ? (
                  <div className="p-8 text-center">
                    <div className="w-6 h-6 border border-[#A68B5B] border-t-transparent animate-spin mx-auto" />
                  </div>
                ) : versions.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#4A5568]">
                    No versions recorded yet. Check out the document and upload
                    a new version.
                  </div>
                ) : (
                  <div className="divide-y divide-[#1A1A1A]">
                    {versions.map((v) => (
                      <div
                        key={v.id}
                        className="p-4 hover:bg-[#111111]/[0.01] transition-colors group"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3">
                            <div className="w-8 h-8 border border-[#2A2A2A] flex items-center justify-center text-xs text-[#A68B5B] font-mono mt-0.5">
                              v{v.versionNumber}
                            </div>
                            <div>
                              <p className="text-sm text-white">{v.fileName}</p>
                              {v.changeNotes && (
                                <p className="text-xs text-[#718096] mt-1">
                                  {v.changeNotes}
                                </p>
                              )}
                              <div className="flex items-center gap-3 mt-2 text-[10px] text-[#4A5568]">
                                <span>{v.uploader?.name ?? "Unknown"}</span>
                                <span>
                                  {new Date(v.createdAt).toLocaleString()}
                                </span>
                                {v.sizeBytes && (
                                  <span>
                                    {(v.sizeBytes / 1024).toFixed(0)} KB
                                  </span>
                                )}
                                {Array.isArray(v.annotations) &&
                                  v.annotations.length > 0 && (
                                    <span className="text-[#A68B5B]">
                                      {v.annotations.length} annotations
                                    </span>
                                  )}
                              </div>
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              if (confirm("Delete this version?"))
                                deleteVersionMut.mutate(v.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1.5 text-[#4A5568] hover:text-[#D4796E] transition-all"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Approvals */}
              <div className="bg-[#0A0A0A] border border-[#1A1A1A]">
                <div className="p-5 border-b border-[#1A1A1A]">
                  <h3 className="text-sm text-white font-medium">
                    Approval Workflow
                  </h3>
                </div>
                {approvalsQuery.isLoading ? (
                  <div className="p-8 text-center">
                    <div className="w-6 h-6 border border-[#A68B5B] border-t-transparent animate-spin mx-auto" />
                  </div>
                ) : approvals.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#4A5568]">
                    No approval requests yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[#1A1A1A]">
                    {approvals.map((a) => (
                      <div key={a.id} className="p-4">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-[10px] text-[#4A5568] font-mono">
                                v{a.versionNumber}
                              </span>
                              <StatusBadge
                                variant={
                                  APPROVAL_STATUS_VARIANT[a.status] ?? "neutral"
                                }
                                label={formatLabel(a.status)}
                              />
                              {a.reviewerRole && (
                                <span className="text-[10px] text-[#6B8EC4] px-2 py-0.5 border border-[#6B8EC4]/20 bg-[#6B8EC4]/10 uppercase tracking-widest">
                                  {a.reviewerRole}
                                </span>
                              )}
                              {a.stampLabel && (
                                <span className="text-[10px] text-[#4A9079] px-2 py-0.5 border border-[#4A9079]/20 bg-[#4A9079]/10">
                                  {a.stampLabel}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#718096] mt-1">
                              Requested by {a.requester?.name ?? "Unknown"}
                              {a.reviewer && (
                                <> · Reviewer: {a.reviewer.name}</>
                              )}
                              {a.reviewedAt && (
                                <>
                                  {" "}
                                  · Reviewed{" "}
                                  {new Date(a.reviewedAt).toLocaleDateString()}
                                </>
                              )}
                            </p>
                            {a.comments && (
                              <p className="text-xs text-[#E1E1E1] mt-2 bg-[#111111] border border-[#1A1A1A] p-2">
                                {a.comments}
                              </p>
                            )}
                          </div>
                          {a.status === "pending" && (
                            <div className="flex gap-2 shrink-0">
                              <button
                                onClick={() =>
                                  updateApprovalMut.mutate({
                                    id: a.id,
                                    payload: {
                                      status: "approved",
                                      stampLabel: "Approved for Construction",
                                    },
                                  })
                                }
                                disabled={updateApprovalMut.isPending}
                                className="px-3 py-1.5 text-[10px] uppercase tracking-wider border border-[#4A9079]/30 text-[#4A9079] hover:bg-[#4A9079]/10 transition-colors disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3 w-3 inline mr-1" />
                                Approve
                              </button>
                              <button
                                onClick={() =>
                                  updateApprovalMut.mutate({
                                    id: a.id,
                                    payload: {
                                      status: "revise",
                                      stampLabel: "Revise & Resubmit",
                                    },
                                  })
                                }
                                disabled={updateApprovalMut.isPending}
                                className="px-3 py-1.5 text-[10px] uppercase tracking-wider border border-[#A68B5B]/30 text-[#A68B5B] hover:bg-[#A68B5B]/10 transition-colors disabled:opacity-50"
                              >
                                Revise
                              </button>
                              <button
                                onClick={() =>
                                  updateApprovalMut.mutate({
                                    id: a.id,
                                    payload: {
                                      status: "rejected",
                                      stampLabel: "Rejected",
                                    },
                                  })
                                }
                                disabled={updateApprovalMut.isPending}
                                className="px-3 py-1.5 text-[10px] uppercase tracking-wider border border-[#9E534F]/30 text-[#9E534F] hover:bg-[#9E534F]/10 transition-colors disabled:opacity-50"
                              >
                                <AlertCircle className="h-3 w-3 inline mr-1" />
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Create Version Modal */}
      {showCreateVersion && selectedDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1A1A1A]">
              <h2 className="text-white font-medium">Check In New Version</h2>
              <button
                onClick={() => setShowCreateVersion(false)}
                className="text-[#4A5568] hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  File Name *
                </label>
                <input
                  type="text"
                  value={versionForm.fileName}
                  onChange={(e) =>
                    setVersionForm({ ...versionForm, fileName: e.target.value })
                  }
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Change Notes
                </label>
                <textarea
                  value={versionForm.changeNotes}
                  rows={3}
                  onChange={(e) =>
                    setVersionForm({
                      ...versionForm,
                      changeNotes: e.target.value,
                    })
                  }
                  placeholder="Describe what changed in this version..."
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-[#1A1A1A]">
              <button
                onClick={() => setShowCreateVersion(false)}
                className="px-5 py-2.5 text-xs text-[#718096] hover:text-white transition-colors uppercase tracking-wider"
              >
                Cancel
              </button>
              <button
                onClick={() =>
                  createVersionMut.mutate({
                    documentId: selectedDoc.id,
                    fileName: versionForm.fileName,
                    changeNotes: versionForm.changeNotes || undefined,
                  })
                }
                disabled={
                  !versionForm.fileName.trim() || createVersionMut.isPending
                }
                className="px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {createVersionMut.isPending ? "Uploading..." : "Check In"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Request Approval Modal */}
      {showRequestApproval && selectedDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1A1A1A]">
              <h2 className="text-white font-medium">Request Approval</h2>
              <button
                onClick={() => setShowRequestApproval(false)}
                className="text-[#4A5568] hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Version Number *
                </label>
                <input
                  type="number"
                  min={1}
                  max={selectedDoc.version}
                  value={approvalForm.versionNumber}
                  onChange={(e) =>
                    setApprovalForm({
                      ...approvalForm,
                      versionNumber: parseInt(e.target.value) || 1,
                    })
                  }
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Reviewer Role
                </label>
                <select
                  value={approvalForm.reviewerRole}
                  onChange={(e) =>
                    setApprovalForm({
                      ...approvalForm,
                      reviewerRole: e.target.value,
                    })
                  }
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                >
                  <option value="">Select role...</option>
                  {REVIEWER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r.charAt(0).toUpperCase() + r.slice(1)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-[#1A1A1A]">
              <button
                onClick={() => setShowRequestApproval(false)}
                className="px-5 py-2.5 text-xs text-[#718096] hover:text-white transition-colors uppercase tracking-wider"
              >
                Cancel
              </button>
              <button
                onClick={() =>
                  createApprovalMut.mutate({
                    documentId: selectedDoc.id,
                    versionNumber: approvalForm.versionNumber,
                    reviewerRole: approvalForm.reviewerRole || undefined,
                  })
                }
                disabled={
                  !approvalForm.versionNumber || createApprovalMut.isPending
                }
                className="flex items-center gap-2 px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />{" "}
                {createApprovalMut.isPending
                  ? "Submitting..."
                  : "Submit Request"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
