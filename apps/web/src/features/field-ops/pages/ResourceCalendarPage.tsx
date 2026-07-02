import { useState, useMemo } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  dateFnsLocalizer,
  Views,
  EventProps,
  View,
} from "react-big-calendar";
import { format, parse, startOfWeek, getDay } from "date-fns";
import { enUS } from "date-fns/locale";
import {
  ArrowLeft,
  Plus,
  Clock,
  User as UserIcon,
  CheckCircle,
  XCircle,
  Filter,
  X,
} from "lucide-react";
import { resourceBookingApi, subcontractorApi } from "@/lib/api";
import { PageHeader } from "@/components/ui";
import {
  ResourceBooking,
  ResourceBookingType,
  ResourceBookingStatus,
  CreateResourceBookingInput,
  UpdateResourceBookingInput,
  Subcontractor,
} from "@pillar/shared";

// react-big-calendar styles
import "react-big-calendar/lib/css/react-big-calendar.css";

const locales = {
  "en-US": enUS,
};

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek,
  getDay,
  locales,
});

const RESOURCE_TYPES: {
  value: ResourceBookingType;
  label: string;
  color: string;
}[] = [
  { value: "crane", label: "Crane", color: "#A68B5B" },
  { value: "loading_dock", label: "Loading Dock", color: "#4A5568" },
  { value: "hoist", label: "Hoist", color: "#718096" },
  { value: "other", label: "Other", color: "#2A2A2A" },
];

interface CalendarEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
  resource: ResourceBooking;
}

export function ResourceCalendarPage() {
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

  const eventStyleGetter = (event: CalendarEvent) => {
    const type = RESOURCE_TYPES.find(
      (t) => t.value === event.resource.resourceType,
    );
    const status = event.resource.status;

    const backgroundColor = type?.color || "#2A2A2A";
    const opacity = status === "approved" ? 1 : 0.6;
    const borderStyle = status === "pending" ? "dashed" : "solid";

    return {
      style: {
        backgroundColor,
        borderRadius: "2px",
        opacity,
        color: "white",
        border: `1px ${borderStyle} rgba(255,255,255,0.3)`,
        display: "block",
        fontSize: "0.75rem",
        fontWeight: 500,
      },
    };
  };

  const CustomEvent = ({ event }: EventProps<CalendarEvent>) => (
    <div className="px-1 py-0.5">
      <div className="flex items-center gap-1">
        {event.resource.status === "pending" && (
          <Clock className="h-3 w-3 animate-pulse" />
        )}
        {event.resource.status === "approved" && (
          <CheckCircle className="h-3 w-3" />
        )}
        <span className="truncate">{event.title}</span>
      </div>
      <div className="text-[10px] opacity-80 truncate">
        {event.resource.subcontractor?.companyName || "No Sub Assigned"}
      </div>
    </div>
  );

  if (isLoadingBookings) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-[#A68B5B] border-t-transparent animate-spin rounded-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 animate-fade">
      <div className="shrink-0">
        <Link
          to={`/projects/${projectId}`}
          className="inline-flex items-center gap-2 text-sm text-[#718096] hover:text-[#A68B5B] transition-colors mb-4"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Project
        </Link>
        <PageHeader
          label="Phase 3: Workflows"
          title="Delivery & Crane Calendar"
          description="Manage site resource scheduling to prevent logistical bottlenecks."
          actions={
            <button
              onClick={() => setShowBookingModal(true)}
              className="btn-gold !py-2.5 !px-5 text-xs"
            >
              <Plus className="h-4 w-4" />
              New Booking
            </button>
          }
        />
      </div>

      {/* Filters & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#111] border border-[#1A1A1A] p-4 rounded-sm">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-[#718096]" />
            <span className="text-xs uppercase tracking-wider text-[#718096] font-medium">
              Filter:
            </span>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSelectedResourceType("all")}
              className={`text-xs px-3 py-1 rounded-full transition-all ${
                selectedResourceType === "all"
                  ? "bg-[#A68B5B] text-black"
                  : "bg-[#111111]/5 text-[#718096] hover:bg-[#111111]/10"
              }`}
            >
              All Resources
            </button>
            {RESOURCE_TYPES.map((type) => (
              <button
                key={type.value}
                onClick={() => setSelectedResourceType(type.value)}
                className={`text-xs px-3 py-1 rounded-full transition-all flex items-center gap-2 ${
                  selectedResourceType === type.value
                    ? "bg-[#A68B5B] text-black"
                    : "bg-[#111111]/5 text-[#718096] hover:bg-[#111111]/10"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: type.color }}
                />
                {type.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-4 text-[10px] uppercase tracking-widest text-[#4A5568]">
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 bg-[#A68B5B] rounded-full" />
            Approved
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 bg-[#A68B5B]/40 border border-dashed border-white/30 rounded-full" />
            Pending
          </div>
        </div>
      </div>

      {/* Calendar Container */}
      <div className="bg-[#111] border border-[#1A1A1A] p-4 rounded-sm h-[700px] rbc-custom-dark">
        <Calendar
          localizer={localizer}
          events={events}
          startAccessor="start"
          endAccessor="end"
          view={view}
          onView={(newView) => setView(newView)}
          date={date}
          onNavigate={(newDate) => setDate(newDate)}
          eventPropGetter={eventStyleGetter}
          components={{
            event: CustomEvent,
          }}
          min={new Date(0, 0, 0, 6, 0, 0)} // 6 AM
          max={new Date(0, 0, 0, 20, 0, 0)} // 8 PM
        />
      </div>

      {/* Sidebar / Pending Approvals for PMs */}
      {bookings.some((b) => b.status === "pending") && (
        <div className="bg-[#111] border border-[#1A1A1A] p-6 rounded-sm">
          <h3 className="text-sm uppercase tracking-[0.2em] text-[#A68B5B] mb-6 font-medium">
            Pending Requests
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {bookings
              .filter((b) => b.status === "pending")
              .map((booking) => (
                <div
                  key={booking.id}
                  className="bg-[#0A0A0A] border border-[#1A1A1A] p-4 rounded-sm group hover:border-[#A68B5B]/30 transition-all"
                >
                  <div className="flex justify-between items-start mb-3">
                    <span className="text-[10px] uppercase tracking-widest text-[#4A5568]">
                      {
                        RESOURCE_TYPES.find(
                          (t) => t.value === booking.resourceType,
                        )?.label
                      }
                    </span>
                    <div className="flex gap-2">
                      <button
                        onClick={() =>
                          updateStatusMutation.mutate({
                            id: booking.id,
                            status: "approved",
                          })
                        }
                        className="text-green-500 hover:text-green-400 transition-colors"
                        title="Approve"
                      >
                        <CheckCircle className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() =>
                          updateStatusMutation.mutate({
                            id: booking.id,
                            status: "rejected",
                          })
                        }
                        className="text-red-500 hover:text-red-400 transition-colors"
                        title="Reject"
                      >
                        <XCircle className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <h4 className="text-white font-medium text-sm mb-1">
                    {booking.title}
                  </h4>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-[#718096]">
                      <Clock className="h-3 w-3" />
                      {format(
                        new Date(booking.startTime),
                        "MMM d, h:mm a",
                      )} - {format(new Date(booking.endTime), "h:mm a")}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[#718096]">
                      <UserIcon className="h-3 w-3" />
                      {booking.subcontractor?.companyName || "General Request"}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Booking Modal */}
      {showBookingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-lg animate-unveil shadow-2xl">
            <div className="flex items-center justify-between p-6 border-b border-[#1A1A1A]">
              <h2 className="text-white font-light tracking-wide text-lg uppercase">
                New Site Resource Request
              </h2>
              <button
                onClick={() => setShowBookingModal(false)}
                className="text-[#4A5568] hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              className="p-6 space-y-5"
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const data: CreateResourceBookingInput = {
                  projectId: projectId!,
                  resourceType: formData.get(
                    "resourceType",
                  ) as ResourceBookingType,
                  title: formData.get("title") as string,
                  description:
                    (formData.get("description") as string) || undefined,
                  startTime: new Date(
                    `${formData.get("date")}T${formData.get("startTime")}`,
                  ).toISOString(),
                  endTime: new Date(
                    `${formData.get("date")}T${formData.get("endTime")}`,
                  ).toISOString(),
                  subcontractorId:
                    (formData.get("subcontractorId") as string) || undefined,
                };
                createMutation.mutate(data);
              }}
            >
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-[10px] text-[#4A5568] uppercase tracking-widest mb-2 font-semibold">
                    Title / Item Description
                  </label>
                  <input
                    name="title"
                    required
                    className="w-full bg-[#111] border border-[#1A1A1A] p-3 text-white text-sm focus:border-[#A68B5B] outline-none transition-all"
                    placeholder="e.g. Steel Delivery (A-1-4)"
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-[#4A5568] uppercase tracking-widest mb-2 font-semibold">
                    Resource
                  </label>
                  <select
                    name="resourceType"
                    className="w-full bg-[#111] border border-[#1A1A1A] p-3 text-white text-sm focus:border-[#A68B5B] outline-none transition-all"
                  >
                    {RESOURCE_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] text-[#4A5568] uppercase tracking-widest mb-2 font-semibold">
                    Subcontractor
                  </label>
                  <select
                    name="subcontractorId"
                    className="w-full bg-[#111] border border-[#1A1A1A] p-3 text-white text-sm focus:border-[#A68B5B] outline-none transition-all"
                  >
                    <option value="">None / Self</option>
                    {(
                      subcontractorsData as unknown as {
                        data?: { data?: { items?: Subcontractor[] } };
                      }
                    )?.data?.data?.items?.map((s: Subcontractor) => (
                      <option key={s.id} value={s.id}>
                        {s.companyName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-2">
                  <label className="block text-[10px] text-[#4A5568] uppercase tracking-widest mb-2 font-semibold">
                    Date
                  </label>
                  <input
                    name="date"
                    type="date"
                    required
                    className="w-full bg-[#111] border border-[#1A1A1A] p-3 text-white text-sm focus:border-[#A68B5B] outline-none transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-[#4A5568] uppercase tracking-widest mb-2 font-semibold">
                    Start Time
                  </label>
                  <input
                    name="startTime"
                    type="time"
                    required
                    className="w-full bg-[#111] border border-[#1A1A1A] p-3 text-white text-sm focus:border-[#A68B5B] outline-none transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-[#4A5568] uppercase tracking-widest mb-2 font-semibold">
                    End Time
                  </label>
                  <input
                    name="endTime"
                    type="time"
                    required
                    className="w-full bg-[#111] border border-[#1A1A1A] p-3 text-white text-sm focus:border-[#A68B5B] outline-none transition-all"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-6 border-t border-[#1A1A1A]">
                <button
                  type="button"
                  onClick={() => setShowBookingModal(false)}
                  className="px-6 py-2.5 text-[10px] uppercase tracking-widest text-[#718096] hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="btn-gold !py-2.5 !px-6 text-[10px]"
                >
                  {createMutation.isPending
                    ? "Submitting..."
                    : "Submit Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
