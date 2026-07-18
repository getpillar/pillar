import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { meetingsApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import type {
  MeetingMinutes,
  MeetingType,
  CreateMeetingMinutesInput,
} from "@pillar/shared";

export function useMeetingMinutes() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    title: "",
    meetingType: "oac" as MeetingType,
    date: new Date().toISOString().split("T")[0],
    startTime: "09:00",
    endTime: "10:00",
    location: "",
  });

  const { data, isLoading } = useQuery({
    queryKey: projectKeys.meetings(projectId!),
    queryFn: () => meetingsApi.list(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: CreateMeetingMinutesInput) => meetingsApi.create(data),
    onSuccess: (res) => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.meetings(projectId!),
      });
      setShowCreate(false);
      navigate(`/projects/${projectId}/meetings/${res.data.data.id}`);
    },
  });

  const meetings = (data?.data?.data as MeetingMinutes[]) ?? [];

  const handleCreate = () => {
    createMutation.mutate({
      projectId: projectId!,
      createdBy: "current_user",
      ...form,
    });
  };

  return {
    projectId,
    meetings,
    isLoading,
    showCreate,
    setShowCreate,
    form,
    setForm,
    handleCreate,
    createMutation,
  };
}
