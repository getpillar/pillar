import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fipChecklistApi } from "@/lib/api";
import { fieldOpsKeys } from "@/lib/query-keys";

export interface CreateFormItem {
  title: string;
  description: string;
}

export interface CreateForm {
  title: string;
  trade: string;
  location: string;
  drawingRef: string;
  specSection: string;
  notes: string;
  items: CreateFormItem[];
}

export const defaultForm: CreateForm = {
  title: "",
  trade: "framing",
  location: "",
  drawingRef: "",
  specSection: "",
  notes: "",
  items: [{ title: "", description: "" }],
};

export function useFipChecklists() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CreateForm>(defaultForm);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const qk = fieldOpsKeys.fipChecklists(projectId!);

  const { data, isLoading } = useQuery({
    queryKey: [...qk, filter],
    queryFn: () =>
      fipChecklistApi.listByProject(projectId!, { status: filter }),
    enabled: !!projectId,
  });

  const { data: summaryData } = useQuery({
    queryKey: [...qk, "summary"],
    queryFn: () => fipChecklistApi.summary(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      fipChecklistApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      setShowCreate(false);
      setForm(defaultForm);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => fipChecklistApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
    },
  });

  const updateItemMutation = useMutation({
    mutationFn: ({
      checklistId,
      itemId,
      result,
    }: {
      checklistId: string;
      itemId: string;
      result: string;
    }) => fipChecklistApi.updateItem(checklistId, itemId, { result }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
    },
  });

  const completeMutation = useMutation({
    mutationFn: (id: string) => fipChecklistApi.complete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const checklists = (data?.data?.data as any[]) ?? [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const summary = (summaryData?.data?.data as any) ?? null;

  const handleCreate = () => {
    const validItems = form.items.filter((i) => i.title.trim() !== "");

    createMutation.mutate({
      projectId,
      title: form.title,
      trade: form.trade,
      location: form.location || undefined,
      drawingRef: form.drawingRef || undefined,
      specSection: form.specSection || undefined,
      notes: form.notes || undefined,
      items: validItems,
    });
  };

  const addItem = () => {
    setForm({
      ...form,
      items: [...form.items, { title: "", description: "" }],
    });
  };

  const updateItem = (
    index: number,
    field: keyof CreateFormItem,
    value: string,
  ) => {
    const newItems = [...form.items];
    // eslint-disable-next-line security/detect-object-injection
    newItems[index][field] = value;
    setForm({ ...form, items: newItems });
  };

  const removeItem = (index: number) => {
    const newItems = form.items.filter((_, i) => i !== index);
    if (newItems.length === 0) newItems.push({ title: "", description: "" });
    setForm({ ...form, items: newItems });
  };

  return {
    projectId,
    filter,
    setFilter,
    showCreate,
    setShowCreate,
    form,
    setForm,
    expandedId,
    setExpandedId,
    isLoading,
    checklists,
    summary,
    createMutation,
    deleteMutation,
    updateItemMutation,
    completeMutation,
    handleCreate,
    addItem,
    updateItem,
    removeItem,
  };
}
