import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import {
  Users,
  Plus,
  X,
  Calendar,
  Clock,
  ArrowLeft,
  ArrowRight,
  CheckCircle,
} from "lucide-react";
import { meetingsApi } from "@/lib/api";
import { PageHeader, EmptyState, StatusBadge } from "@/components/ui";
import { MEETING_STATUS_VARIANT } from "@/lib/constants";
import type { MeetingMinutes, MeetingType } from "@pillar/shared";

const MEETING_TYPES: { value: MeetingType; label: string }[] = [
  { value: "oac", label: "OAC" },
  { value: "progress", label: "Progress" },
  { value: "safety", label: "Safety" },
  { value: "preconstruction", label: "Preconstruction" },
  { value: "coordination", label: "Coordination" },
  { value: "other", label: "Other" },
];

export function MeetingMinutesPage() {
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
    queryKey: ["meetings", projectId],
    queryFn: () => meetingsApi.list(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => meetingsApi.create(data),
    onSuccess: (res) => {
      queryClient.invalidateQueries({
        queryKey: ["meetings", projectId],
      });
      setShowCreate(false);
      // Navigate to the newly created meeting details page
      navigate(`/projects/${projectId}/meetings/${res.data.data.id}`);
    },
  });

  const meetings = (data?.data?.data as MeetingMinutes[]) ?? [];

  const handleCreate = () => {
    createMutation.mutate({
      projectId,
      ...form,
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border border-[#A68B5B] border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <Link
          to={`/projects/${projectId}`}
          className="inline-flex items-center gap-2 text-sm text-[#718096] hover:text-[#A68B5B] transition-colors mb-4"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Project
        </Link>
      </div>

      <PageHeader
        label="Project Coordination"
        title="Meeting Minutes"
        description="Record official meeting minutes, track attendance, and assign action items."
        actions={
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
          >
            <Plus className="h-4 w-4" />
            New Meeting
          </button>
        }
      />

      {/* Meetings List */}
      {meetings.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6 text-[#4A5568]" strokeWidth={1.5} />}
          title="No meetings recorded"
          description="Start logging your project meetings to keep everyone aligned and track action items."
          action={
            <button
              onClick={() => setShowCreate(true)}
              className="px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
            >
              Start First Meeting
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {meetings.map((meeting: MeetingMinutes) => (
            <Link
              key={meeting.id}
              to={`/projects/${projectId}/meetings/${meeting.id}`}
              className="bg-[#0A0A0A] border border-[#1A1A1A] p-5 hover:border-[#A68B5B]/50 transition-colors group flex flex-col h-full"
            >
              <div className="flex items-start justify-between mb-4">
                <span className="text-[10px] text-[#A68B5B] font-mono tracking-widest uppercase">
                  {meeting.meetingNumber}
                </span>
                <StatusBadge
                  variant={MEETING_STATUS_VARIANT[meeting.status] ?? "neutral"}
                  label={meeting.status}
                />
              </div>

              <div className="flex-1">
                <h3 className="text-base font-medium text-white group-hover:text-[#A68B5B] transition-colors line-clamp-1">
                  {meeting.title}
                </h3>

                <div className="flex items-center gap-2 mt-2">
                  <span className="text-xs px-2 py-0.5 bg-[#111111] text-[#718096] uppercase tracking-wider">
                    {meeting.meetingType}
                  </span>
                </div>

                <div className="mt-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs text-[#718096]">
                    <Calendar className="h-3.5 w-3.5" />
                    {new Date(meeting.date).toLocaleDateString()}
                  </div>
                  {(meeting.startTime || meeting.endTime) && (
                    <div className="flex items-center gap-2 text-xs text-[#718096]">
                      <Clock className="h-3.5 w-3.5" />
                      {meeting.startTime}{" "}
                      {meeting.endTime ? `- ${meeting.endTime}` : ""}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-[#1A1A1A] flex items-center justify-between">
                <div className="flex items-center gap-4 text-xs text-[#718096]">
                  <span className="flex items-center gap-1.5" title="Attendees">
                    <Users className="h-3.5 w-3.5" />
                    {meeting.attendees ? meeting.attendees.length : 0}
                  </span>
                  <span
                    className="flex items-center gap-1.5"
                    title="Open Action Items"
                  >
                    <CheckCircle className="h-3.5 w-3.5" />
                    {(
                      meeting as MeetingMinutes & {
                        _count?: { actionItems?: number };
                      }
                    )._count?.actionItems ?? 0}
                  </span>
                </div>
                <ArrowRight className="h-4 w-4 text-[#4A5568] group-hover:text-[#A68B5B] transition-colors" />
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1A1A1A]">
              <h2 className="text-white font-medium">New Meeting</h2>
              <button
                onClick={() => setShowCreate(false)}
                className="text-[#4A5568] hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Meeting Title *
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g., Weekly OAC Meeting"
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Type *
                  </label>
                  <select
                    value={form.meetingType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        meetingType: e.target.value as MeetingType,
                      })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors uppercase"
                  >
                    {MEETING_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Date *
                  </label>
                  <input
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Start Time
                  </label>
                  <input
                    type="time"
                    value={form.startTime}
                    onChange={(e) =>
                      setForm({ ...form, startTime: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    End Time
                  </label>
                  <input
                    type="time"
                    value={form.endTime}
                    onChange={(e) =>
                      setForm({ ...form, endTime: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Location (Optional)
                </label>
                <input
                  type="text"
                  value={form.location}
                  onChange={(e) =>
                    setForm({ ...form, location: e.target.value })
                  }
                  placeholder="e.g., Jobsite Trailer or Zoom Link"
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-[#1A1A1A]">
              <button
                onClick={() => setShowCreate(false)}
                className="px-5 py-2.5 text-xs text-[#718096] hover:text-white transition-colors uppercase tracking-wider"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={!form.title || !form.date || createMutation.isPending}
                className="px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {createMutation.isPending ? "Creating..." : "Create & Start"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
