import { useState, useMemo } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { resourceBookingApi, subcontractorApi } from "@/lib/api";
import { fieldOpsKeys, subcontractorKeys } from "@/lib/query-keys";
import { Views, View } from "react-big-calendar";
import {
  ResourceBooking,
  ResourceBookingType,
  ResourceBookingStatus,
  CreateResourceBookingInput,
  UpdateResourceBookingInput,
  Subcontractor,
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
    queryKey: fieldOpsKeys.resourceBookings(projectId!),
    queryFn: () => resourceBookingApi.listByProject(projectId!),
    enabled: !!projectId,
  });

  const { data: subcontractorsResponse } = useQuery({
    queryKey: subcontractorKeys.all,
    queryFn: () => subcontractorApi.list({ limit: "100" }),
  });

  const subcontractors = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (subcontractorsResponse?.data?.data?.items || []) as Subcontractor[];
  }, [subcontractorsResponse]);

  const createMutation = useMutation({
    mutationFn: (data: CreateResourceBookingInput) =>
      resourceBookingApi.create(data as unknown as Record<string, unknown>),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: fieldOpsKeys.resourceBookings(projectId!),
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
        queryKey: fieldOpsKeys.resourceBookings(projectId!),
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
    subcontractors,
    createMutation,
    updateStatusMutation,
    events,
    bookings,
  };
}
