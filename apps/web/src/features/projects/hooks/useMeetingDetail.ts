import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { meetingsApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import type { MeetingMinutes, ActionItemPriority } from "@pillar/shared";

export function useMeetingDetail() {
  const { projectId, meetingId } = useParams<{
    projectId: string;
    meetingId: string;
  }>();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"notes" | "attendees" | "actions">(
    "notes",
  );

  const [showAddAction, setShowAddAction] = useState(false);
  const [actionForm, setActionForm] = useState({
    description: "",
    assigneeName: "",
    priority: "medium" as ActionItemPriority,
  });

  const [showAddAttendee, setShowAddAttendee] = useState(false);
  const [attendeeForm, setAttendeeForm] = useState({
    name: "",
    company: "",
    role: "",
    email: "",
  });

  const [notesForm, setNotesForm] = useState({
    agenda: "",
    notes: "",
  });

  const { data, isLoading } = useQuery({
    queryKey: projectKeys.meetingDetail(meetingId!),
    queryFn: () => meetingsApi.get(meetingId!),
    enabled: !!meetingId,
  });

  const meeting = data?.data?.data as MeetingMinutes;

  const publishMutation = useMutation({
    mutationFn: () => meetingsApi.publish(meetingId!),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.meetingDetail(meetingId!),
      });
      queryClient.invalidateQueries({
        queryKey: projectKeys.meetings(projectId!),
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (updateData: Record<string, unknown>) =>
      meetingsApi.update(meetingId!, updateData),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.meetingDetail(meetingId!),
      });
    },
  });

  const addActionMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      meetingsApi.createActionItem(meetingId!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.meetingDetail(meetingId!),
      });
      setShowAddAction(false);
      setActionForm({ description: "", assigneeName: "", priority: "medium" });
    },
  });

  const updateActionMutation = useMutation({
    mutationFn: ({
      actionId,
      data,
    }: {
      actionId: string;
      data: Record<string, unknown>;
    }) => meetingsApi.updateActionItem(meetingId!, actionId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.meetingDetail(meetingId!),
      });
    },
  });

  const deleteActionMutation = useMutation({
    mutationFn: (actionId: string) =>
      meetingsApi.deleteActionItem(meetingId!, actionId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.meetingDetail(meetingId!),
      });
    },
  });

  const handleSaveNotes = () => {
    updateMutation.mutate({
      agenda: notesForm.agenda || meeting?.agenda,
      notes: notesForm.notes || meeting?.notes,
    });
  };

  const handleCreateAction = () => {
    addActionMutation.mutate({
      description: actionForm.description,
      assigneeName: actionForm.assigneeName || undefined,
      priority: actionForm.priority,
    });
  };

  const toggleAttendeePresence = (index: number) => {
    if (!meeting?.attendees) return;
    const newAttendees = [...meeting.attendees];
    // eslint-disable-next-line security/detect-object-injection
    newAttendees[index] = {
      // eslint-disable-next-line security/detect-object-injection
      ...newAttendees[index],
      // eslint-disable-next-line security/detect-object-injection
      isPresent: !newAttendees[index].isPresent,
    };
    updateMutation.mutate({ attendees: newAttendees });
  };

  return {
    projectId,
    meetingId,
    activeTab,
    setActiveTab,
    showAddAction,
    setShowAddAction,
    actionForm,
    setActionForm,
    showAddAttendee,
    setShowAddAttendee,
    attendeeForm,
    setAttendeeForm,
    notesForm,
    setNotesForm,
    meeting,
    isLoading,
    publishMutation,
    updateMutation,
    updateActionMutation,
    deleteActionMutation,
    handleSaveNotes,
    handleCreateAction,
    toggleAttendeePresence,
  };
}
