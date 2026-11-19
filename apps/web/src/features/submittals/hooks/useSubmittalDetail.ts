import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, useNavigate } from "react-router-dom";
import { submittalsApi } from "@/lib/api/submittals.api";
import { submittalKeys } from "@/lib/query-keys";

export interface ApprovalStep {
  id: string;
  stepNumber: number;
  role: string;
  status: string;
  comments?: string | null;
  actionDate?: string | null;
  assignee?: { id: string; name: string; avatarUrl?: string | null } | null;
}

export interface DistributionMember {
  id: string;
  userId?: string | null;
  email?: string | null;
  role?: string | null;
  user?: { id: string; name: string; email: string } | null;
}

export interface SubmittalDetail {
  id: string;
  projectId: string;
  submittalNumber: string;
  title: string;
  description?: string | null;
  type: string;
  specSection?: string | null;
  status: string;
  priority: string;
  ballInCourt: string;
  dueDate: string;
  leadTimeDays?: number | null;
  requiredOnSiteDate?: string | null;
  revisionNumber: number;
  previousSubmittalId?: string | null;
  dateSubmitted?: string | null;
  dateReviewed?: string | null;
  dateClosed?: string | null;
  officialResponse?: string | null;
  assignedTo?: { id: string; name: string; avatarUrl?: string | null } | null;
  creator?: { id: string; name: string; avatarUrl?: string | null } | null;
  reviewedBy?: { id: string; name: string; avatarUrl?: string | null } | null;
  attachments: Array<{
    id: string;
    fileName: string;
    fileUrl: string;
    fileSize: number;
    fileType: string;
  }>;
  approvalSteps: ApprovalStep[];
  distributions: DistributionMember[];
  previousSubmittal?: {
    id: string;
    submittalNumber: string;
    revisionNumber: number;
    status: string;
  } | null;
  revisions: Array<{
    id: string;
    submittalNumber: string;
    revisionNumber: number;
    status: string;
    createdAt: string;
  }>;
  createdAt: string;
}

export function useSubmittalDetail() {
  const { projectId, submittalId } = useParams<{
    projectId: string;
    submittalId: string;
  }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<
    "workflow" | "history" | "distribution"
  >("workflow");
  const [showActionModal, setShowActionModal] = useState(false);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [actionForm, setActionForm] = useState<{
    action: string;
    comments: string;
    officialResponse: string;
  }>({
    action: "approve",
    comments: "",
    officialResponse: "",
  });
  const [distForm, setDistForm] = useState<{ email: string; role: string }>({
    email: "",
    role: "",
  });
  const [revisionNotes, setRevisionNotes] = useState("");

  const detailQuery = useQuery({
    queryKey: submittalKeys.detail(submittalId!),
    queryFn: () =>
      submittalsApi
        .get(submittalId!)
        .then((res) => (res.data as { data: SubmittalDetail }).data),
    enabled: !!submittalId,
  });

  const historyQuery = useQuery({
    queryKey: submittalKeys.history(submittalId!),
    queryFn: () =>
      submittalsApi
        .getHistory(submittalId!)
        .then((res) => (res.data as { data: unknown }).data),
    enabled: !!submittalId && activeTab === "history",
  });

  const submitMutation = useMutation({
    mutationFn: () => submittalsApi.submit(submittalId!),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: submittalKeys.detail(submittalId!),
      });
      queryClient.invalidateQueries({
        queryKey: submittalKeys.list(projectId!),
      });
    },
  });

  const actionMutation = useMutation({
    mutationFn: ({
      stepId,
      payload,
    }: {
      stepId: string;
      payload: { action: string; comments?: string; officialResponse?: string };
    }) => submittalsApi.takeApprovalAction(submittalId!, stepId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: submittalKeys.detail(submittalId!),
      });
      queryClient.invalidateQueries({
        queryKey: submittalKeys.list(projectId!),
      });
      setShowActionModal(false);
      setActionForm({ action: "approve", comments: "", officialResponse: "" });
    },
  });

  const revisionMutation = useMutation({
    mutationFn: (notes?: string) =>
      submittalsApi.createRevision(submittalId!, { notes }),
    onSuccess: (res: { data: { data?: { id?: string } } }) => {
      queryClient.invalidateQueries({
        queryKey: submittalKeys.list(projectId!),
      });
      const newRev = res.data.data;
      if (newRev?.id) {
        navigate(`/projects/${projectId}/submittals/${newRev.id}`);
      }
    },
  });

  const addDistMutation = useMutation({
    mutationFn: (payload: { email: string; role: string }) =>
      submittalsApi.addDistribution(submittalId!, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: submittalKeys.detail(submittalId!),
      });
      setDistForm({ email: "", role: "" });
    },
  });

  const removeDistMutation = useMutation({
    mutationFn: (distId: string) => submittalsApi.removeDistribution(distId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: submittalKeys.detail(submittalId!),
      });
    },
  });

  const uploadAttachmentMutation = useMutation({
    mutationFn: ({ file, description }: { file: File; description?: string }) =>
      submittalsApi.uploadAttachment(submittalId!, file, description),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: submittalKeys.detail(submittalId!),
      });
    },
  });

  const deleteAttachmentMutation = useMutation({
    mutationFn: (attachmentId: string) =>
      submittalsApi.deleteAttachment(submittalId!, attachmentId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: submittalKeys.detail(submittalId!),
      });
    },
  });

  const submittal = detailQuery.data;

  const handleOpenActionModal = (stepId: string) => {
    setSelectedStepId(stepId);
    setShowActionModal(true);
  };

  const handleTakeAction = () => {
    if (!selectedStepId) return;
    actionMutation.mutate({
      stepId: selectedStepId,
      payload: actionForm,
    });
  };

  const handleAddDistribution = () => {
    if (!distForm.email.trim()) return;
    addDistMutation.mutate(distForm);
  };

  return {
    projectId,
    submittalId,
    submittal,
    isLoading: detailQuery.isLoading,
    activeTab,
    setActiveTab,
    showActionModal,
    setShowActionModal,
    selectedStepId,
    actionForm,
    setActionForm,
    distForm,
    setDistForm,
    revisionNotes,
    setRevisionNotes,
    historyData: historyQuery.data,
    isLoadingHistory: historyQuery.isLoading,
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
  };
}
