import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { changeOrderApi } from "@/lib/api";

export interface CreateForm {
  title: string;
  description: string;
  reason: string;
  priority: string;
  drawingRef: string;
  specSection: string;
}

export interface ItemForm {
  category: string;
  description: string;
  quantity: string;
  unitCost: string;
  notes: string;
}

export const defaultForm: CreateForm = {
  title: "",
  description: "",
  reason: "",
  priority: "medium",
  drawingRef: "",
  specSection: "",
};

export const defaultItemForm: ItemForm = {
  category: "labor",
  description: "",
  quantity: "1",
  unitCost: "",
  notes: "",
};

export function useChangeOrders() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [showAddItem, setShowAddItem] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [form, setForm] = useState<CreateForm>(defaultForm);
  const [itemForm, setItemForm] = useState<ItemForm>(defaultItemForm);

  const { data, isLoading } = useQuery({
    queryKey: ["change-orders", projectId, statusFilter],
    queryFn: () =>
      changeOrderApi.listByProject(projectId!, {
        ...(statusFilter && { status: statusFilter }),
      }),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => changeOrderApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["change-orders", projectId],
      });
      setShowCreate(false);
      setForm(defaultForm);
    },
  });

  const submitMutation = useMutation({
    mutationFn: (id: string) => changeOrderApi.submit(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["change-orders", projectId],
      });
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => changeOrderApi.approve(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["change-orders", projectId],
      });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      changeOrderApi.reject(id, { reason }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["change-orders", projectId],
      });
      setRejectingId(null);
      setRejectReason("");
    },
  });

  const addItemMutation = useMutation({
    mutationFn: ({
      coId,
      data,
    }: {
      coId: string;
      data: Record<string, unknown>;
    }) => changeOrderApi.addItem(coId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["change-orders", projectId],
      });
      setShowAddItem(null);
      setItemForm(defaultItemForm);
    },
  });

  const removeItemMutation = useMutation({
    mutationFn: ({ coId, itemId }: { coId: string; itemId: string }) =>
      changeOrderApi.removeItem(coId, itemId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["change-orders", projectId],
      });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const changeOrders = (data?.data?.data as any[]) ?? [];

  const deleteMutation = useMutation({
    mutationFn: changeOrderApi.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["change-orders", projectId] });
    },
  });

  const summary = data?.data?.summary || {
    totalAmount: 0,
    pendingCount: 0,
    approvedCount: 0,
    rejectedCount: 0,
  };

  const handleCreate = () => {
    createMutation.mutate({
      projectId,
      ...form,
    });
  };

  const handleAddItem = (coId: string) => {
    addItemMutation.mutate({
      coId,
      data: {
        category: itemForm.category,
        description: itemForm.description,
        quantity: parseFloat(itemForm.quantity),
        unitCost: parseFloat(itemForm.unitCost),
        notes: itemForm.notes || undefined,
      },
    });
  };

  return {
    summary,
    deleteMutation,
    projectId,
    statusFilter,
    setStatusFilter,
    showCreate,
    setShowCreate,
    showAddItem,
    setShowAddItem,
    rejectingId,
    setRejectingId,
    rejectReason,
    setRejectReason,
    form,
    setForm,
    itemForm,
    setItemForm,
    isLoading,
    changeOrders,
    createMutation,
    submitMutation,
    approveMutation,
    rejectMutation,
    addItemMutation,
    removeItemMutation,
    handleCreate,
    handleAddItem,
  };
}
