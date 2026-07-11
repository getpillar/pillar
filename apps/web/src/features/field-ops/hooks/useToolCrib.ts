import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toolCribApi } from "@/lib/api";

export interface ItemForm {
  name: string;
  category: string;
  description: string;
  serialNumber: string;
  quantity: number;
  condition: string;
  storageLocation: string;
  notes: string;
}

export const defaultItemForm: ItemForm = {
  name: "",
  category: "tool",
  description: "",
  serialNumber: "",
  quantity: 1,
  condition: "good",
  storageLocation: "",
  notes: "",
};

export interface CheckoutForm {
  quantity: number;
  expectedReturnAt: string;
  conditionOut: string;
  notesOut: string;
}

export const defaultCheckoutForm: CheckoutForm = {
  quantity: 1,
  expectedReturnAt: "",
  conditionOut: "good",
  notesOut: "",
};

export interface ReturnForm {
  checkoutId: string;
  conditionIn: string;
  notesIn: string;
}

export const defaultReturnForm: ReturnForm = {
  checkoutId: "",
  conditionIn: "good",
  notesIn: "",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyItem = any;

export function useToolCrib() {
  const { projectId } = useParams<{ projectId: string }>();
  const qc = useQueryClient();
  const [catFilter, setCatFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<ItemForm>(defaultItemForm);
  const [checkoutItemId, setCheckoutItemId] = useState<string | null>(null);
  const [coForm, setCoForm] = useState<CheckoutForm>(defaultCheckoutForm);
  const [returnItemId, setReturnItemId] = useState<string | null>(null);
  const [retForm, setRetForm] = useState<ReturnForm>(defaultReturnForm);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const qk = ["tool-crib", projectId];
  const { data, isLoading } = useQuery({
    queryKey: qk,
    queryFn: () => toolCribApi.listByProject(projectId!),
    enabled: !!projectId,
  });

  const createMut = useMutation({
    mutationFn: (d: Record<string, unknown>) => toolCribApi.create(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk });
      setShowCreate(false);
      setForm(defaultItemForm);
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => toolCribApi.delete(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
  });

  const checkoutMut = useMutation({
    mutationFn: ({ id, d }: { id: string; d: Record<string, unknown> }) =>
      toolCribApi.checkout(id, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk });
      setCheckoutItemId(null);
      setCoForm(defaultCheckoutForm);
    },
  });

  const returnMut = useMutation({
    mutationFn: ({ id, d }: { id: string; d: Record<string, unknown> }) =>
      toolCribApi.returnItem(id, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk });
      setReturnItemId(null);
      setRetForm(defaultReturnForm);
    },
  });

  let items: AnyItem[] = (data?.data?.data as AnyItem[]) ?? [];
  if (catFilter) items = items.filter((i: AnyItem) => i.category === catFilter);

  const totalItems = items.length;
  const checkedOutCount = items.filter(
    (i: AnyItem) => i.availableQty < i.quantity,
  ).length;
  const overdueCount = items.reduce(
    (n: number, i: AnyItem) =>
      n +
      (i.checkouts?.filter(
        (c: AnyItem) =>
          !c.returnedAt &&
          c.expectedReturnAt &&
          new Date(c.expectedReturnAt) < new Date(),
      ).length ?? 0),
    0,
  );

  const handleCreate = () => {
    createMut.mutate({
      projectId,
      name: form.name,
      category: form.category,
      description: form.description || undefined,
      serialNumber: form.serialNumber || undefined,
      quantity: form.quantity,
      condition: form.condition,
      storageLocation: form.storageLocation || undefined,
      notes: form.notes || undefined,
    });
  };

  const handleCheckout = () => {
    if (!checkoutItemId) return;
    checkoutMut.mutate({
      id: checkoutItemId,
      d: {
        quantity: coForm.quantity,
        conditionOut: coForm.conditionOut,
        expectedReturnAt: coForm.expectedReturnAt
          ? new Date(coForm.expectedReturnAt).toISOString()
          : undefined,
        notesOut: coForm.notesOut || undefined,
      },
    });
  };

  const handleReturn = () => {
    if (!returnItemId) return;
    returnMut.mutate({
      id: returnItemId,
      d: {
        checkoutId: retForm.checkoutId,
        conditionIn: retForm.conditionIn,
        notesIn: retForm.notesIn || undefined,
      },
    });
  };

  return {
    defaultCheckoutForm,
    defaultReturnForm,
    projectId,
    catFilter,
    setCatFilter,
    showCreate,
    setShowCreate,
    form,
    setForm,
    checkoutItemId,
    setCheckoutItemId,
    coForm,
    setCoForm,
    returnItemId,
    setReturnItemId,
    retForm,
    setRetForm,
    expandedId,
    setExpandedId,
    isLoading,
    items,
    createMut,
    deleteMut,
    checkoutMut,
    returnMut,
    handleCreate,
    handleCheckout,
    handleReturn,
    totalItems,
    checkedOutCount,
    overdueCount,
  };
}
