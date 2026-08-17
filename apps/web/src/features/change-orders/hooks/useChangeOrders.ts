import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import type {
  CreateChangeOrderInput,
  CreateChangeOrderItemInput,
  ChangeOrderItemCategory,
} from "@pillar/shared";
import { changeOrderApi } from "@/lib/api";
import { changeOrderKeys } from "@/lib/query-keys";

export interface CreateForm {
  title: string;
  description: string;
  reason: string;
  changeOrderType: string;
  priority: string;
  drawingRef: string;
  specSection: string;
}

export interface ItemForm {
  category: ChangeOrderItemCategory;
  description: string;
  quantity: string;
  unitCost: string;
  notes: string;
}

export const defaultForm: CreateForm = {
  title: "",
  description: "",
  reason: "",
  changeOrderType: "pco",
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

export interface ChangeOrderListItem {
  id: string;
  coNumber: string;
  title: string;
  description?: string | null;
  status: string;
  priority: string;
  estimatedCost?: number | null;
  approvedCost?: number | null;
  scheduleDays?: number | null;
  scheduleImpact?: boolean | null;
  createdAt: string;
  submittedAt?: string | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  requester?: { name: string } | null;
  approvedBy?: { name: string } | null;
  items?: {
    id: string;
    category: string;
    description: string;
    quantity: number;
    unitCost: number;
    totalCost: number;
  }[];
}

export function useChangeOrders() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [showAddItem, setShowAddItem] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [form, setForm] = useState<CreateForm>(defaultForm);
  const [itemForm, setItemForm] = useState<ItemForm>(defaultItemForm);

  const { data, isLoading } = useQuery({
    queryKey: changeOrderKeys.list(projectId!, statusFilter),
    queryFn: () =>
      changeOrderApi.listByProject(projectId!, {
        ...(statusFilter && { status: statusFilter }),
        ...(typeFilter && { changeOrderType: typeFilter }),
      }),
    enabled: !!projectId,
  });

  const { data: budgetVarianceData } = useQuery({
    queryKey: ["change-orders", "budget-variance", projectId],
    queryFn: () => changeOrderApi.getBudgetVariance(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: CreateChangeOrderInput) => changeOrderApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: changeOrderKeys.project(projectId!),
      });
      queryClient.invalidateQueries({
        queryKey: ["change-orders", "budget-variance", projectId],
      });
      setShowCreate(false);
      setForm(defaultForm);
    },
  });

  const submitMutation = useMutation({
    mutationFn: (id: string) => changeOrderApi.submit(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: changeOrderKeys.project(projectId!),
      });
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => changeOrderApi.approve(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: changeOrderKeys.project(projectId!),
      });
      queryClient.invalidateQueries({
        queryKey: ["change-orders", "budget-variance", projectId],
      });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      changeOrderApi.reject(id, { reason }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: changeOrderKeys.project(projectId!),
      });
      queryClient.invalidateQueries({
        queryKey: ["change-orders", "budget-variance", projectId],
      });
      setRejectingId(null);
      setRejectReason("");
    },
  });

  const addItemMutation = useMutation({
    mutationFn: ({
      coId,
      item,
    }: {
      coId: string;
      item: CreateChangeOrderItemInput;
    }) => changeOrderApi.addItem(coId, item),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: changeOrderKeys.project(projectId!),
      });
      queryClient.invalidateQueries({
        queryKey: ["change-orders", "budget-variance", projectId],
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
        queryKey: changeOrderKeys.project(projectId!),
      });
    },
  });

  const changeOrders = (data?.data?.items as ChangeOrderListItem[]) ?? [];

  const deleteMutation = useMutation({
    mutationFn: changeOrderApi.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: changeOrderKeys.project(projectId!),
      });
    },
  });

  const summary = data?.data?.summary || {
    totalAmount: 0,
    pendingCount: 0,
    approvedCount: 0,
    rejectedCount: 0,
  };

  const budgetVariance = budgetVarianceData?.data || {
    originalBudget: 0,
    netApprovedCOs: 0,
    pendingCOsAmount: 0,
    revisedBudget: 0,
    actualCost: 0,
    projectedVariance: 0,
  };

  const handleCreate = () => {
    createMutation.mutate({
      projectId: projectId!,
      ...form,
    } as unknown as CreateChangeOrderInput);
  };

  const handleAddItem = (coId: string) => {
    addItemMutation.mutate({
      coId,
      item: {
        changeOrderId: coId,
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
    budgetVariance,
    deleteMutation,
    projectId,
    statusFilter,
    setStatusFilter,
    typeFilter,
    setTypeFilter,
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
