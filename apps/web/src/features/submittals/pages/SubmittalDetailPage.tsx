import { Link } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileCheck,
  Calendar,
  User,
  Send,
  GitBranch,
  Users,
  Plus,
  Trash2,
  AlertTriangle,
  FileText,
  Building,
  Upload,
  Loader2,
} from "lucide-react";
import { StatusBadge } from "@/components/ui";
import { useSubmittalDetail } from "@/features/submittals/hooks/useSubmittalDetail";
import { STATUS_VARIANT } from "@/features/submittals/hooks/useSubmittals";

export function SubmittalDetailPage() {
  const {
    projectId,
    submittal,
    isLoading,
    activeTab,
    setActiveTab,
    showActionModal,
    setShowActionModal,
    actionForm,
    setActionForm,
    distForm,
    setDistForm,
    revisionNotes,
    setRevisionNotes,
    submitMutation,
    actionMutation,
    revisionMutation,
    addDistMutation,
    removeDistMutation,
    uploadAttachmentMutation,
    deleteAttachmentMutation,
    handleOpenActionModal,
    handleTakeAction,
    handleAddDistribution,
  } = useSubmittalDetail();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border border-[#A68B5B] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!submittal) {
    return (
      <div className="p-8 text-center">
        <h2 className="text-xl font-semibold text-white">
          Submittal Not Found
        </h2>
        <p className="text-gray-400 mt-2">
          The requested submittal could not be loaded.
        </p>
        <Link
          to={`/projects/${projectId}/submittals`}
          className="inline-flex items-center gap-2 mt-4 text-sm text-[#A68B5B] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Submittals
        </Link>
      </div>
    );
  }

  const formatLabel = (s: string) => s.replace(/_/g, " ");

  const getStepIcon = (status: string) => {
    if (status === "approved" || status === "approved_as_noted")
      return <CheckCircle2 className="h-5 w-5 text-emerald-400" />;
    if (status === "rejected")
      return <AlertCircle className="h-5 w-5 text-rose-400" />;
    if (status === "under_review")
      return <Clock className="h-5 w-5 text-amber-400 animate-pulse" />;
    return <Clock className="h-5 w-5 text-gray-500" />;
  };

  return (
    <div className="space-y-6">
      {/* Navigation Header */}
      <div>
        <Link
          to={`/projects/${projectId}/submittals`}
          className="inline-flex items-center gap-2 text-sm text-[#718096] hover:text-[#A68B5B] transition-colors mb-3"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Submittals
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-[#12161F] p-6 border border-[#1E2638] rounded-xl shadow-lg">
          <div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono font-bold px-2.5 py-1 bg-[#1E2638] text-[#A68B5B] rounded-md border border-[#2D3748]">
                {submittal.submittalNumber}
              </span>
              <span className="text-xs font-semibold px-2 py-0.5 bg-[#A68B5B]/10 text-[#A68B5B] rounded border border-[#A68B5B]/20">
                Rev {submittal.revisionNumber}
              </span>
              <StatusBadge
                label={formatLabel(submittal.status)}
                variant={STATUS_VARIANT[submittal.status] || "neutral"}
              />
            </div>
            <h1 className="text-2xl font-bold text-white mt-2">
              {submittal.title}
            </h1>
            <p className="text-sm text-gray-400 mt-1">
              Spec Section:{" "}
              <span className="text-gray-200 font-mono">
                {submittal.specSection || "N/A"}
              </span>{" "}
              • Type:{" "}
              <span className="text-gray-200 capitalize">
                {formatLabel(submittal.type)}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            {submittal.status === "draft" && (
              <button
                onClick={() => submitMutation.mutate()}
                disabled={submitMutation.isPending}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#A68B5B] text-black font-semibold rounded-lg hover:bg-[#b89b6c] transition-colors shadow-md disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {submitMutation.isPending
                  ? "Submitting..."
                  : "Submit for Review"}
              </button>
            )}

            {(submittal.status === "rejected" ||
              submittal.status === "revise_and_resubmit") && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Revision notes..."
                  value={revisionNotes}
                  onChange={(e) => setRevisionNotes(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-[#1E2638] border border-[#2D3748] rounded-md text-white placeholder-gray-500 focus:outline-none focus:border-[#A68B5B]"
                />
                <button
                  onClick={() => revisionMutation.mutate(revisionNotes)}
                  disabled={revisionMutation.isPending}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white font-semibold text-sm rounded-lg hover:bg-indigo-500 transition-colors shadow-md disabled:opacity-50"
                >
                  <GitBranch className="h-4 w-4" />
                  Create Rev {submittal.revisionNumber + 1}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Target Date Warning Banner */}
      {submittal.requiredOnSiteDate && submittal.leadTimeDays && (
        <div className="flex items-center justify-between p-4 bg-amber-900/20 border border-amber-600/30 rounded-xl text-amber-300 text-sm">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0" />
            <div>
              <span className="font-semibold">Required On-Site Date:</span>{" "}
              {new Date(submittal.requiredOnSiteDate).toLocaleDateString()} (
              {submittal.leadTimeDays} days lead time)
            </div>
          </div>
          <div className="text-xs text-amber-400 font-mono bg-amber-950/60 px-3 py-1 rounded border border-amber-700/40">
            Lead Time Target Active
          </div>
        </div>
      )}

      {/* Main Tabs */}
      <div className="border-b border-[#1E2638] flex items-center gap-6">
        <button
          onClick={() => setActiveTab("workflow")}
          className={`pb-3 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === "workflow"
              ? "border-[#A68B5B] text-[#A68B5B]"
              : "border-transparent text-gray-400 hover:text-white"
          }`}
        >
          Approval Workflow & Review
        </button>
        <button
          onClick={() => setActiveTab("history")}
          className={`pb-3 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === "history"
              ? "border-[#A68B5B] text-[#A68B5B]"
              : "border-transparent text-gray-400 hover:text-white"
          }`}
        >
          Revision History ({submittal.revisions.length})
        </button>
        <button
          onClick={() => setActiveTab("distribution")}
          className={`pb-3 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === "distribution"
              ? "border-[#A68B5B] text-[#A68B5B]"
              : "border-transparent text-gray-400 hover:text-white"
          }`}
        >
          Distribution List ({submittal.distributions.length})
        </button>
      </div>

      {/* Tab 1: Workflow */}
      {activeTab === "workflow" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Stepper & Details */}
          <div className="lg:col-span-2 space-y-6">
            {/* Stepper Card */}
            <div className="bg-[#12161F] p-6 border border-[#1E2638] rounded-xl shadow-md">
              <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                <FileCheck className="h-5 w-5 text-[#A68B5B]" /> Approval Steps
                Chain
              </h3>

              {submittal.approvalSteps.length === 0 ? (
                <p className="text-gray-400 text-sm italic">
                  No approval chain initialized yet. Click &quot;Submit for
                  Review&quot; to initialize the workflow.
                </p>
              ) : (
                <div className="space-y-4">
                  {submittal.approvalSteps.map((step) => (
                    <div
                      key={step.id}
                      className={`p-4 border rounded-xl transition-all ${
                        step.status === "under_review"
                          ? "bg-amber-950/10 border-amber-500/40 shadow-sm"
                          : step.status === "approved" ||
                              step.status === "approved_as_noted"
                            ? "bg-emerald-950/10 border-emerald-500/30"
                            : step.status === "rejected"
                              ? "bg-rose-950/10 border-rose-500/30"
                              : "bg-[#1A202C]/60 border-[#2D3748]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="flex items-center justify-center w-8 h-8 rounded-full bg-[#1E2638] font-bold text-xs text-[#A68B5B] border border-[#2D3748]">
                            #{step.stepNumber}
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-white capitalize">
                              {step.role} Review
                            </h4>
                            <p className="text-xs text-gray-400">
                              Assignee:{" "}
                              {step.assignee
                                ? step.assignee.name
                                : "Unassigned"}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          {getStepIcon(step.status)}
                          <span className="text-xs font-semibold capitalize text-gray-300">
                            {formatLabel(step.status)}
                          </span>

                          {(step.status === "under_review" ||
                            step.status === "pending") &&
                            submittal.status !== "closed" && (
                              <button
                                onClick={() => handleOpenActionModal(step.id)}
                                className="px-3 py-1 text-xs bg-[#A68B5B] text-black font-bold rounded hover:bg-[#b89b6c] transition-colors ml-2"
                              >
                                Take Action
                              </button>
                            )}
                        </div>
                      </div>

                      {step.comments && (
                        <div className="mt-3 p-3 bg-[#0F131C] border border-[#1E2638] rounded-lg text-xs text-gray-300">
                          <span className="font-semibold text-[#A68B5B]">
                            Reviewer Notes:
                          </span>{" "}
                          {step.comments}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Submittal Description & Official Response */}
            <div className="bg-[#12161F] p-6 border border-[#1E2638] rounded-xl shadow-md space-y-4">
              <div>
                <h4 className="text-sm font-semibold text-gray-400">
                  Description / Scope
                </h4>
                <p className="text-sm text-gray-200 mt-1 whitespace-pre-wrap">
                  {submittal.description || "No description provided."}
                </p>
              </div>

              {submittal.officialResponse && (
                <div className="pt-4 border-t border-[#1E2638]">
                  <h4 className="text-sm font-semibold text-[#A68B5B]">
                    Official Response
                  </h4>
                  <p className="text-sm text-gray-200 mt-1 bg-[#1A202C] p-3 rounded-lg border border-[#2D3748]">
                    {submittal.officialResponse}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right Col: Sidebar Summary */}
          <div className="space-y-6">
            <div className="bg-[#12161F] p-5 border border-[#1E2638] rounded-xl shadow-md space-y-4 text-sm">
              <h3 className="text-base font-semibold text-white pb-3 border-b border-[#1E2638]">
                Submittal Metadata
              </h3>

              <div className="flex items-center justify-between">
                <span className="text-gray-400 flex items-center gap-2">
                  <Building className="h-4 w-4 text-[#A68B5B]" /> Ball in Court
                </span>
                <span className="font-bold text-white capitalize">
                  {formatLabel(submittal.ballInCourt)}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-gray-400 flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-[#A68B5B]" /> Due Date
                </span>
                <span className="font-semibold text-gray-200">
                  {new Date(submittal.dueDate).toLocaleDateString()}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-gray-400 flex items-center gap-2">
                  <User className="h-4 w-4 text-[#A68B5B]" /> Creator
                </span>
                <span className="font-semibold text-gray-200">
                  {submittal.creator?.name || "N/A"}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-gray-400 flex items-center gap-2">
                  <User className="h-4 w-4 text-[#A68B5B]" /> Assigned Reviewer
                </span>
                <span className="font-semibold text-gray-200">
                  {submittal.assignedTo?.name || "Unassigned"}
                </span>
              </div>

              {submittal.dateSubmitted && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-400">Date Submitted</span>
                  <span className="text-xs text-gray-300 font-mono">
                    {new Date(submittal.dateSubmitted).toLocaleString()}
                  </span>
                </div>
              )}

              {submittal.dateReviewed && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-400">Date Reviewed</span>
                  <span className="text-xs text-gray-300 font-mono">
                    {new Date(submittal.dateReviewed).toLocaleString()}
                  </span>
                </div>
              )}
            </div>

            {/* Attachments Card (GAP-01) */}
            <div className="bg-[#12161F] p-5 border border-[#1E2638] rounded-xl shadow-md">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-semibold text-white flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[#A68B5B]" /> Attachments (
                  {submittal.attachments.length})
                </h3>
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1 text-xs bg-[#1A202C] hover:bg-[#252D3D] text-white border border-[#2D3748] rounded-lg transition-colors">
                  <Upload className="h-3.5 w-3.5 text-[#A68B5B]" />
                  <span>Upload</span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        uploadAttachmentMutation.mutate({ file });
                        e.target.value = "";
                      }
                    }}
                    disabled={uploadAttachmentMutation.isPending}
                  />
                </label>
              </div>

              {uploadAttachmentMutation.isPending && (
                <div className="flex items-center gap-2 text-xs text-[#A68B5B] py-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Uploading attachment...</span>
                </div>
              )}

              {submittal.attachments.length === 0 ? (
                <p className="text-xs text-gray-400 italic">
                  No attachments attached.
                </p>
              ) : (
                <div className="space-y-2">
                  {submittal.attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between p-2.5 bg-[#1A202C] hover:bg-[#252D3D] rounded-lg border border-[#2D3748] transition-colors text-xs text-gray-200 group"
                    >
                      <a
                        href={att.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-2 truncate font-medium flex-1 mr-2 hover:text-[#A68B5B] transition-colors"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#A68B5B] shrink-0" />
                        <span className="truncate">{att.fileName}</span>
                        <span className="text-gray-400 text-[10px] shrink-0">
                          ({(att.fileSize / 1024).toFixed(1)} KB)
                        </span>
                      </a>
                      <button
                        onClick={() => deleteAttachmentMutation.mutate(att.id)}
                        disabled={deleteAttachmentMutation.isPending}
                        title="Delete attachment"
                        className="text-gray-400 hover:text-red-400 p-1 rounded transition-colors shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Revision History */}
      {activeTab === "history" && (
        <div className="bg-[#12161F] p-6 border border-[#1E2638] rounded-xl shadow-md space-y-6">
          <h3 className="text-lg font-semibold text-white flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-[#A68B5B]" /> Submittal Lineage &
            Revisions
          </h3>

          <div className="space-y-4">
            {submittal.previousSubmittal && (
              <div className="p-4 bg-[#1A202C] border border-[#2D3748] rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs font-mono text-[#A68B5B] uppercase">
                    Previous Revision
                  </span>
                  <h4 className="text-sm font-bold text-white mt-1">
                    {submittal.previousSubmittal.submittalNumber} (Rev{" "}
                    {submittal.previousSubmittal.revisionNumber})
                  </h4>
                </div>
                <Link
                  to={`/projects/${projectId}/submittals/${submittal.previousSubmittal.id}`}
                  className="px-3 py-1 text-xs bg-[#1E2638] text-white border border-[#2D3748] rounded hover:border-[#A68B5B]"
                >
                  View Previous
                </Link>
              </div>
            )}

            <div className="p-4 bg-[#A68B5B]/10 border border-[#A68B5B]/30 rounded-xl flex items-center justify-between">
              <div>
                <span className="text-xs font-mono text-[#A68B5B] font-bold uppercase">
                  Current Active Submittal
                </span>
                <h4 className="text-sm font-bold text-white mt-1">
                  {submittal.submittalNumber} (Rev {submittal.revisionNumber})
                </h4>
              </div>
              <StatusBadge
                label={formatLabel(submittal.status)}
                variant={STATUS_VARIANT[submittal.status] || "neutral"}
              />
            </div>

            {submittal.revisions.map((rev) => (
              <div
                key={rev.id}
                className="p-4 bg-[#1A202C] border border-[#2D3748] rounded-xl flex items-center justify-between"
              >
                <div>
                  <span className="text-xs font-mono text-gray-400">
                    Child Revision
                  </span>
                  <h4 className="text-sm font-bold text-white mt-1">
                    {rev.submittalNumber} (Rev {rev.revisionNumber})
                  </h4>
                  <p className="text-xs text-gray-400">
                    {new Date(rev.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <Link
                  to={`/projects/${projectId}/submittals/${rev.id}`}
                  className="px-3 py-1 text-xs bg-[#1E2638] text-white border border-[#2D3748] rounded hover:border-[#A68B5B]"
                >
                  View Revision
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Distribution List */}
      {activeTab === "distribution" && (
        <div className="bg-[#12161F] p-6 border border-[#1E2638] rounded-xl shadow-md space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <Users className="h-5 w-5 text-[#A68B5B]" /> Distribution List
            </h3>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="email"
              placeholder="Enter email address..."
              value={distForm.email}
              onChange={(e) =>
                setDistForm({ ...distForm, email: e.target.value })
              }
              className="flex-1 px-3 py-2 bg-[#1A202C] border border-[#2D3748] rounded-lg text-sm text-white focus:outline-none focus:border-[#A68B5B]"
            />
            <input
              type="text"
              placeholder="Role (e.g. Architect, Owner Rep)"
              value={distForm.role}
              onChange={(e) =>
                setDistForm({ ...distForm, role: e.target.value })
              }
              className="w-full sm:w-48 px-3 py-2 bg-[#1A202C] border border-[#2D3748] rounded-lg text-sm text-white focus:outline-none focus:border-[#A68B5B]"
            />
            <button
              onClick={handleAddDistribution}
              disabled={addDistMutation.isPending || !distForm.email}
              className="px-4 py-2 bg-[#A68B5B] text-black font-semibold text-sm rounded-lg hover:bg-[#b89b6c] transition-colors flex items-center justify-center gap-2"
            >
              <Plus className="h-4 w-4" /> Add Member
            </button>
          </div>

          <div className="space-y-3">
            {submittal.distributions.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between p-3.5 bg-[#1A202C] border border-[#2D3748] rounded-lg text-sm text-gray-200"
              >
                <div>
                  <div className="font-semibold text-white">
                    {d.user?.name || d.email}
                  </div>
                  <div className="text-xs text-gray-400">
                    {d.email || d.user?.email} • {d.role || "Recipient"}
                  </div>
                </div>
                <button
                  onClick={() => removeDistMutation.mutate(d.id)}
                  className="p-1.5 text-gray-400 hover:text-rose-400 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Workflow Action Modal */}
      {showActionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-[#12161F] border border-[#1E2638] rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-white">
              Take Reviewer Action
            </h3>

            <div>
              <label className="text-xs font-semibold text-gray-300 block mb-1">
                Decision
              </label>
              <select
                value={actionForm.action}
                onChange={(e) =>
                  setActionForm({ ...actionForm, action: e.target.value })
                }
                className="w-full px-3 py-2 bg-[#1A202C] border border-[#2D3748] rounded-lg text-sm text-white focus:outline-none focus:border-[#A68B5B]"
              >
                <option value="approve">Approve</option>
                <option value="approve_as_noted">Approve as Noted</option>
                <option value="revise_and_resubmit">Revise and Resubmit</option>
                <option value="reject">Reject</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-300 block mb-1">
                Reviewer Comments
              </label>
              <textarea
                rows={3}
                placeholder="Enter feedback or notes..."
                value={actionForm.comments}
                onChange={(e) =>
                  setActionForm({ ...actionForm, comments: e.target.value })
                }
                className="w-full px-3 py-2 bg-[#1A202C] border border-[#2D3748] rounded-lg text-sm text-white focus:outline-none focus:border-[#A68B5B]"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-300 block mb-1">
                Official Response Note
              </label>
              <input
                type="text"
                placeholder="Official stamp or statement..."
                value={actionForm.officialResponse}
                onChange={(e) =>
                  setActionForm({
                    ...actionForm,
                    officialResponse: e.target.value,
                  })
                }
                className="w-full px-3 py-2 bg-[#1A202C] border border-[#2D3748] rounded-lg text-sm text-white focus:outline-none focus:border-[#A68B5B]"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setShowActionModal(false)}
                className="px-4 py-2 text-xs text-gray-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleTakeAction}
                disabled={actionMutation.isPending}
                className="px-4 py-2 bg-[#A68B5B] text-black font-bold text-xs rounded-lg hover:bg-[#b89b6c] transition-colors"
              >
                {actionMutation.isPending ? "Submitting..." : "Submit Action"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
