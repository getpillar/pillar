import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { submittalsApi } from "@/lib/api/submittals.api";
import { submittalKeys } from "@/lib/query-keys";
import type {
  CreateSubmittalInput,
  UpdateSubmittalInput,
} from "@pillar/shared";

export const SUBMITTAL_TYPES = [
  "product_data",
  "shop_drawing",
  "sample",
  "mockup",
  "other",
] as const;

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;

export const BALL_IN_COURT_OPTIONS = [
  "contractor",
  "architect",
  "engineer",
  "owner",
  "consultant",
] as const;

export const STATUS_OPTIONS = [
  "draft",
  "open",
  "under_review",
  "approved",
  "approved_as_noted",
  "revise_and_resubmit",
  "rejected",
  "closed",
] as const;

export const FILTER_TABS = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "open", label: "Open" },
  { value: "under_review", label: "Under Review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "closed", label: "Closed" },
];

export const STATUS_VARIANT: Record<
  string,
  "neutral" | "warning" | "success" | "danger"
> = {
  draft: "neutral",
  open: "warning",
  under_review: "warning",
  approved: "success",
  approved_as_noted: "success",
  closed: "success",
  revise_and_resubmit: "danger",
  rejected: "danger",
};

export interface SubmittalRow {
  id: string;
  submittalNumber: string;
  title: string;
  description?: string | null;
  type: string;
  specSection?: string | null;
  status: string;
  priority: string;
  ballInCourt: string;
  dueDate: string;
  dateSubmitted?: string | null;
  dateReviewed?: string | null;
  officialResponse?: string | null;
  assignedTo?: { id: string; name: string; avatarUrl?: string | null } | null;
  creator?: { id: string; name: string } | null;
  reviewedBy?: { id: string; name: string } | null;
  createdAt: string;
}

export interface CreateForm {
  title: string;
  description: string;
  type: string;
  specSection: string;
  priority: string;
  dueDate: string;
  assignedToId: string;
}

export const defaultCreateForm: CreateForm = {
  title: "",
  description: "",
  type: "product_data",
  specSection: "",
  priority: "normal",
  dueDate: new Date(Date.now() + 14 * 86400000).toISOString().split("T")[0],
  assignedToId: "",
};

export function useSubmittals() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<CreateForm>(defaultCreateForm);

  const qk = submittalKeys.list(projectId!);

  const { data, isLoading } = useQuery({
    queryKey: qk,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: () =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      submittalsApi.listByProject(projectId!).then((r: any) => r.data),
    enabled: !!projectId,
  });

  const detailQuery = useQuery({
    queryKey: submittalKeys.detail(selectedId!),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: () => submittalsApi.get(selectedId!).then((r: any) => r.data),
    enabled: !!selectedId,
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateSubmittalInput) =>
      submittalsApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      setShowCreate(false);
      setForm(defaultCreateForm);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateSubmittalInput;
    }) => submittalsApi.update(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      if (selectedId)
        queryClient.invalidateQueries({
          queryKey: submittalKeys.detail(selectedId!),
        });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => submittalsApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      setSelectedId(null);
    },
  });

  const allSubmittals: SubmittalRow[] = data?.data ?? [];
  let submittals =
    filter === "all"
      ? allSubmittals
      : allSubmittals.filter((s) => s.status === filter);

  if (searchTerm.trim()) {
    const q = searchTerm.toLowerCase();
    submittals = submittals.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.submittalNumber.toLowerCase().includes(q) ||
        s.specSection?.toLowerCase().includes(q),
    );
  }

  const selectedSubmittal: SubmittalRow | undefined = detailQuery.data?.data;

  const handleCreate = () => {
    createMutation.mutate({
      projectId: projectId!,
      title: form.title,
      description: form.description || null,
      type: form.type as unknown as CreateSubmittalInput["type"],
      specSection: form.specSection || null,
      priority: form.priority as unknown as CreateSubmittalInput["priority"],
      dueDate: new Date(form.dueDate),
      assignedToId: form.assignedToId || null,
    } as unknown as CreateSubmittalInput);
  };

  const handleStatusChange = (id: string, status: string) => {
    updateMutation.mutate({
      id,
      payload: { status: status as unknown as UpdateSubmittalInput["status"] },
    });
  };

  return {
    projectId,
    filter,
    setFilter,
    searchTerm,
    setSearchTerm,
    showCreate,
    setShowCreate,
    selectedId,
    setSelectedId,
    form,
    setForm,
    isLoading,
    submittals,
    selectedSubmittal,
    createMutation,
    updateMutation,
    deleteMutation,
    handleCreate,
    handleStatusChange,
  };
}
