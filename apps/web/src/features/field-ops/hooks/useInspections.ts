import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { inspectionApi } from "@/lib/api";
import { fieldOpsKeys } from "@/lib/query-keys";
import type {
  CreateInspectionInput,
  InspectionType,
  CompleteInspectionInput,
  Inspection,
} from "@pillar/shared";

export interface CreateForm {
  title: string;
  inspectionType: string;
  scheduledDate: string;
  scheduledTime: string;
  inspectorName: string;
  inspectorCompany: string;
  location: string;
  description: string;
}

export const defaultForm: CreateForm = {
  title: "",
  inspectionType: "structural",
  scheduledDate: "",
  scheduledTime: "",
  inspectorName: "",
  inspectorCompany: "",
  location: "",
  description: "",
};

export function useInspections() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CreateForm>(defaultForm);

  const { data, isLoading } = useQuery({
    queryKey: fieldOpsKeys.inspections(projectId!, statusFilter),
    queryFn: () =>
      inspectionApi.listByProject(projectId!, {
        ...(statusFilter && { status: statusFilter }),
      }),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: CreateInspectionInput) => inspectionApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: fieldOpsKeys.inspections(projectId!),
      });
      setShowCreate(false);
      setForm(defaultForm);
    },
  });

  const completeMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: CompleteInspectionInput }) =>
      inspectionApi.complete(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: fieldOpsKeys.inspections(projectId!),
      });
    },
  });

  const { data: coReadinessData } = useQuery({
    queryKey: ["co-readiness", projectId],
    queryFn: () => inspectionApi.getCOReadiness(projectId!),
    enabled: !!projectId,
  });

  const reinspectionMutation = useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: { scheduledDate: string; notes?: string };
    }) => inspectionApi.requestReinspection(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: fieldOpsKeys.inspections(projectId!),
      });
      queryClient.invalidateQueries({
        queryKey: ["co-readiness", projectId],
      });
    },
  });

  const inspections = (data?.data as Inspection[]) ?? [];

  const coReadiness = coReadinessData?.data || {
    score: 0,
    breakdown: {
      permits: { total: 0, approved: 0, score: 0 },
      inspections: { total: 0, passed: 0, score: 0 },
      punchList: { total: 0, closed: 0, score: 0 },
      finalInspectionPassed: false,
    },
    blockers: [],
  };

  const handleCreate = () => {
    // Combine date and time
    let scheduledAt = form.scheduledDate;
    if (form.scheduledDate && form.scheduledTime) {
      scheduledAt = `${form.scheduledDate}T${form.scheduledTime}:00Z`;
    }

    createMutation.mutate({
      projectId: projectId!,
      title: form.title,
      inspectionType: form.inspectionType as unknown as InspectionType,
      scheduledAt: scheduledAt || undefined,
      inspectorName: form.inspectorName || undefined,
      inspectorCompany: form.inspectorCompany || undefined,
      location: form.location || undefined,
      description: form.description || undefined,
    } as unknown as CreateInspectionInput);
  };

  return {
    projectId,
    statusFilter,
    setStatusFilter,
    showCreate,
    setShowCreate,
    form,
    setForm,
    isLoading,
    inspections,
    coReadiness,
    createMutation,
    completeMutation,
    reinspectionMutation,
    handleCreate,
  };
}
