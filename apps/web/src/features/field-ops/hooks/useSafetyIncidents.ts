import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  CreateSafetyIncidentInput,
  SafetyIncidentType,
  SafetySeverity,
} from "@pillar/shared";
import { safetyIncidentApi } from "@/lib/api";
import { fieldOpsKeys } from "@/lib/query-keys";

export interface IncidentForm {
  title: string;
  description: string;
  incidentType: string;
  severity: string;
  incidentDate: string;
  incidentTime: string;
  location: string;
  injuredParty: string;
  immediateAction: string;
}

export const defaultForm: IncidentForm = {
  title: "",
  description: "",
  incidentType: "near_miss",
  severity: "low",
  incidentDate: new Date().toISOString().split("T")[0],
  incidentTime: "",
  location: "",
  injuredParty: "",
  immediateAction: "",
};

export function useSafetyIncidents() {
  const { projectId } = useParams<{ projectId: string }>();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<IncidentForm>(defaultForm);

  const isProjectScoped = !!projectId;

  const { data, isLoading } = useQuery({
    queryKey: fieldOpsKeys.safetyIncidents(projectId, statusFilter),
    queryFn: () =>
      isProjectScoped
        ? safetyIncidentApi.listByProject(projectId!, {
            ...(statusFilter && { status: statusFilter }),
          })
        : safetyIncidentApi.list({
            ...(statusFilter && { status: statusFilter }),
          }),
  });

  const createMut = useMutation({
    mutationFn: (d: CreateSafetyIncidentInput) => safetyIncidentApi.create(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: fieldOpsKeys.safetyIncidents() });
      setShowCreate(false);
      setForm(defaultForm);
    },
  });

  const investigateMut = useMutation({
    mutationFn: (id: string) => safetyIncidentApi.investigate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: fieldOpsKeys.safetyIncidents() });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const incidents = (data?.data?.data as any[]) ?? [];

  const handleCreate = () => {
    if (!projectId) return;
    createMut.mutate({
      projectId,
      title: form.title,
      description: form.description,
      incidentType: form.incidentType as SafetyIncidentType,
      severity: form.severity as SafetySeverity,
      incidentDate: new Date(form.incidentDate),
      incidentTime: form.incidentTime || undefined,
      location: form.location || undefined,
      injuredParty: form.injuredParty || undefined,
      immediateAction: form.immediateAction || undefined,
    } as unknown as CreateSafetyIncidentInput);
  };

  const reportedCount = incidents.filter(
    (i: { status: string }) => i.status === "reported",
  ).length;
  const investigatingCount = incidents.filter(
    (i: { status: string }) => i.status === "investigating",
  ).length;
  const criticalCount = incidents.filter(
    (i: { severity: string }) =>
      i.severity === "critical" || i.severity === "high",
  ).length;

  return {
    projectId,
    isProjectScoped,
    statusFilter,
    setStatusFilter,
    showCreate,
    setShowCreate,
    form,
    setForm,
    isLoading,
    incidents,
    createMut,
    investigateMut,
    handleCreate,
    reportedCount,
    investigatingCount,
    criticalCount,
  };
}
