import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { punchListApi } from "@/lib/api/field-ops.api";
import { fieldOpsKeys } from "@/lib/query-keys";
import type { CreatePunchListItemInput } from "@pillar/shared";

type PunchCategory = NonNullable<CreatePunchListItemInput["category"]>;
type PunchPriority = NonNullable<CreatePunchListItemInput["priority"]>;

export interface PunchForm {
  title: string;
  category: PunchCategory;
  priority: PunchPriority;
  location: string;
  floor: string;
  room: string;
  description: string;
  dueDate: string;
}

export const defaultForm: PunchForm = {
  title: "",
  category: "general",
  priority: "medium",
  location: "",
  floor: "",
  room: "",
  description: "",
  dueDate: "",
};

export function usePunchList() {
  const { projectId } = useParams<{ projectId: string }>();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [resolveId, setResolveId] = useState<string | null>(null);
  const [resolution, setResolution] = useState("");
  const [form, setForm] = useState<PunchForm>(defaultForm);

  const { data, isLoading } = useQuery({
    queryKey: fieldOpsKeys.punchList(projectId!, statusFilter),
    queryFn: () =>
      punchListApi.listByProject(projectId!, {
        ...(statusFilter && { status: statusFilter }),
      }),
    enabled: !!projectId,
  });

  const createMut = useMutation({
    mutationFn: (d: CreatePunchListItemInput) => punchListApi.create(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: fieldOpsKeys.punchList(projectId!) });
      setShowCreate(false);
      setForm(defaultForm);
    },
  });

  const resolveMut = useMutation({
    mutationFn: ({ id, resolution }: { id: string; resolution: string }) =>
      punchListApi.resolve(id, { resolution }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: fieldOpsKeys.punchList(projectId!) });
      setResolveId(null);
      setResolution("");
    },
  });

  const verifyMut = useMutation({
    mutationFn: (id: string) => punchListApi.verify(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: fieldOpsKeys.punchList(projectId!) });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items = (data?.data?.data as any[]) ?? [];

  const handleCreate = () => {
    createMut.mutate({
      projectId: projectId!,
      title: form.title,
      category: form.category,
      priority: form.priority,
      location: form.location || undefined,
      floor: form.floor || undefined,
      room: form.room || undefined,
      description: form.description || "N/A",
      dueDate: form.dueDate || undefined,
    });
  };

  const openCount = items.filter(
    (i: { status: string }) =>
      i.status === "open" || i.status === "in_progress",
  ).length;
  const resolvedCount = items.filter(
    (i: { status: string }) => i.status === "resolved",
  ).length;
  const verifiedCount = items.filter(
    (i: { status: string }) => i.status === "verified",
  ).length;

  return {
    projectId,
    statusFilter,
    setStatusFilter,
    showCreate,
    setShowCreate,
    resolveId,
    setResolveId,
    resolution,
    setResolution,
    form,
    setForm,
    isLoading,
    items,
    createMut,
    resolveMut,
    verifyMut,
    handleCreate,
    openCount,
    resolvedCount,
    verifiedCount,
  };
}
