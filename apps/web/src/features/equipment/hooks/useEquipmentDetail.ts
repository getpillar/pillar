import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { equipmentApi } from "@/lib/api";
import { equipmentKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/features/auth";

export function useEquipmentDetail() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [showCheckout, setShowCheckout] = useState(false);
  const [showCheckin, setShowCheckin] = useState(false);

  // Form states
  const [condition, setCondition] = useState("good");
  const [notes, setNotes] = useState("");
  const [projectId, setProjectId] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: equipmentKeys.detail(id!),
    queryFn: () => equipmentApi.get(id!).then((res) => res.data),
    enabled: !!id,
  });

  const checkoutMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      equipmentApi.checkout(id!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: equipmentKeys.detail(id!) });
      setShowCheckout(false);
      setNotes("");
    },
  });

  const checkinMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      equipmentApi.checkin(id!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: equipmentKeys.detail(id!) });
      setShowCheckin(false);
      setNotes("");
    },
  });

  const equipment = data?.data;

  const handleCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    checkoutMutation.mutate({
      assignedToId: user.id,
      projectId: projectId || undefined,
      notes,
    });
  };

  const handleCheckin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    checkinMutation.mutate({
      condition,
      notes,
      returnedById: user.id,
    });
  };

  return {
    id,
    user,
    showCheckout,
    setShowCheckout,
    showCheckin,
    setShowCheckin,
    condition,
    setCondition,
    notes,
    setNotes,
    projectId,
    setProjectId,
    equipment,
    isLoading,
    checkoutMutation,
    checkinMutation,
    handleCheckout,
    handleCheckin,
  };
}
