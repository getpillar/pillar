import { useState, useMemo } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { resourceBookingApi, subcontractorApi } from "@/lib/api";
import { Views, View } from "react-big-calendar";
import {
  ResourceBooking,
  ResourceBookingType,
  ResourceBookingStatus,
  CreateResourceBookingInput,
  UpdateResourceBookingInput,
} from "@pillar/shared";

export function useResourceCalendar() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>(Views.WEEK);
  const [date, setDate] = useState(new Date());
  const [selectedResourceType, setSelectedResourceType] = useState<
    ResourceBookingType | "all"
  >("all");
  const [showBookingModal, setShowBookingModal] = useState(false);

  const { data: bookingsData, isLoading: isLoadingBookings } = useQuery({
    queryKey: ["resource-bookings", projectId],
    queryFn: () => resourceBookingApi.listByProject(projectId!),
    enabled: !!projectId,
  });

  const { data: subcontractorsData } = useQuery({
    queryKey: ["subcontractors"],
    queryFn: () => subcontractorApi.list({ limit: "100" }),
  });

  const createMutation = useMutation({
    mutationFn: (data: CreateResourceBookingInput) =>
      resourceBookingApi.create(data as unknown as Record<string, unknown>),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["resource-bookings", projectId],
      });
      setShowBookingModal(false);
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: ResourceBookingStatus;
    }) =>
      resourceBookingApi.update(id, { status } as UpdateResourceBookingInput),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["resource-bookings", projectId],
      });
    },
  });

  const bookings = useMemo(() => {
    const raw = (bookingsData?.data?.data || []) as ResourceBooking[];
    if (selectedResourceType === "all") return raw;
    return raw.filter((b) => b.resourceType === selectedResourceType);
  }, [bookingsData, selectedResourceType]);

  const events = useMemo(() => {
    return bookings.map((b) => ({
      id: b.id,
      title: b.title,
      start: new Date(b.startTime),
      end: new Date(b.endTime),
      resource: b,
    }));
  }, [bookings]);

  return {
    projectId,
    view,
    setView,
    date,
    setDate,
    selectedResourceType,
    setSelectedResourceType,
    showBookingModal,
    setShowBookingModal,
    isLoadingBookings,
    subcontractorsData,
    createMutation,
    updateStatusMutation,
    events,
    bookings,
  };
}
