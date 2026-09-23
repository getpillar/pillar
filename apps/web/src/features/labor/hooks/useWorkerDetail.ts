import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { workerApi, shiftApi } from "@/lib/api";
import { laborKeys } from "@/lib/query-keys";
import type {
  CreateWorkerSkillInput,
  CreateShiftAssignmentInput,
} from "@pillar/shared";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";

export function useWorkerDetail() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [isSkillModalOpen, setIsSkillModalOpen] = useState(false);
  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);

  const { data: worker, isLoading } = useQuery({
    queryKey: laborKeys.workerDetail(id!),
    queryFn: () => workerApi.getWorker(id!),
    enabled: !!id,
  });

  const addSkillMutation = useMutation({
    mutationFn: (data: CreateWorkerSkillInput) =>
      workerApi.addSkill({ id: id!, data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: laborKeys.workerDetail(id!) });
      setIsSkillModalOpen(false);
      toast.success("Skill added successfully");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Failed to add skill"));
    },
  });

  const removeSkillMutation = useMutation({
    mutationFn: (skillId: string) =>
      workerApi.removeSkill({ id: id!, skillId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: laborKeys.workerDetail(id!) });
      toast.success("Skill removed successfully");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Failed to remove skill"));
    },
  });

  const addShiftMutation = useMutation({
    mutationFn: (data: CreateShiftAssignmentInput) =>
      shiftApi.createShift(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: laborKeys.workerDetail(id!) });
      setIsShiftModalOpen(false);
      toast.success("Shift assigned successfully");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Failed to add shift"));
    },
  });

  const handleAddSkill = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const payload: CreateWorkerSkillInput = {
      skillName: formData.get("skillName") as string,
      proficiency: formData.get("level") as
        | "beginner"
        | "intermediate"
        | "advanced"
        | "expert",
      certRequired: formData.get("certified") === "on",
      // Note: licenseNumber and expiresAt might not exist in CreateWorkerSkillInput.
      // Assuming they are handled or ignored by the API if sent extra.
    } as unknown as CreateWorkerSkillInput;
    addSkillMutation.mutate(payload);
  };

  const handleAddShift = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const startTime = new Date(formData.get("startTime") as string);
    const endTime = new Date(formData.get("endTime") as string);
    const payload: CreateShiftAssignmentInput = {
      workerId: id!,
      projectId: formData.get("projectId") as string,
      status: "scheduled",
      shiftDate: startTime.toISOString(),
      startTime: startTime.toISOString(),
      endTime: endTime.toISOString(),
      hoursScheduled: Math.abs(endTime.getTime() - startTime.getTime()) / 36e5,
      shiftType: formData.get("shiftType") as string,
      notes: (formData.get("notes") as string) || undefined,
    };
    addShiftMutation.mutate(payload);
  };

  return {
    id,
    isSkillModalOpen,
    setIsSkillModalOpen,
    isShiftModalOpen,
    setIsShiftModalOpen,
    worker,
    isLoading,
    addSkillMutation,
    removeSkillMutation,
    addShiftMutation,
    handleAddSkill,
    handleAddShift,
  };
}
