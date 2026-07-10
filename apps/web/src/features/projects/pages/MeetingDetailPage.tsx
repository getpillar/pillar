import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { useState } from "react";
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  CheckCircle,
  Users,
  FileText,
  ListTodo,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { meetingsApi } from "@/lib/api";
import { StatusBadge } from "@/components/ui";
import { MEETING_STATUS_VARIANT } from "@/lib/constants";
import type {
  MeetingMinutes,
  MeetingActionItem,
  MeetingAttendee,
  ActionItemPriority,
} from "@pillar/shared";

export function MeetingDetailPage() {
  const { projectId, meetingId } = useParams<{
    projectId: string;
    meetingId: string;
  }>();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"notes" | "attendees" | "actions">(
    "notes",
  );

  // Forms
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
    queryKey: ["meeting", meetingId],
    queryFn: () => meetingsApi.get(meetingId!),
    enabled: !!meetingId,
  });

  const meeting = data?.data?.data as MeetingMinutes;

  const publishMutation = useMutation({
    mutationFn: () => meetingsApi.publish(meetingId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["meeting", meetingId] });
      queryClient.invalidateQueries({ queryKey: ["meetings", projectId] });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (updateData: Record<string, unknown>) =>
      meetingsApi.update(meetingId!, updateData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["meeting", meetingId] });
    },
  });

  const addActionMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      meetingsApi.createActionItem(meetingId!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["meeting", meetingId] });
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
      queryClient.invalidateQueries({ queryKey: ["meeting", meetingId] });
    },
  });

  const deleteActionMutation = useMutation({
    mutationFn: (actionId: string) =>
      meetingsApi.deleteActionItem(meetingId!, actionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["meeting", meetingId] });
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border border-[#A68B5B] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!meeting) return <div>Meeting not found</div>;

  const handleSaveNotes = () => {
    updateMutation.mutate({
      agenda: notesForm.agenda || meeting.agenda,
      notes: notesForm.notes || meeting.notes,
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
    if (!meeting.attendees) return;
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

  const handleAddAttendee = () => {
    const newAttendees = [
      ...(meeting.attendees || []),
      { ...attendeeForm, isPresent: true },
    ];
    updateMutation.mutate({ attendees: newAttendees });
    setShowAddAttendee(false);
    setAttendeeForm({ name: "", company: "", role: "", email: "" });
  };

  const handleRemoveAttendee = (index: number) => {
    if (!meeting.attendees) return;
    const newAttendees = meeting.attendees.filter((_, i) => i !== index);
    updateMutation.mutate({ attendees: newAttendees });
  };

  return (
    <div className="max-w-5xl mx-auto pb-12">
      <Link
        to={`/projects/${projectId}/meetings`}
        className="inline-flex items-center gap-2 text-sm text-[#718096] hover:text-[#A68B5B] transition-colors mb-6"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Meetings
      </Link>

      {/* Header */}
      <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6 mb-6">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <span className="text-[10px] text-[#A68B5B] font-mono tracking-widest uppercase bg-[#A68B5B]/10 px-2 py-0.5">
                {meeting.meetingNumber}
              </span>
              <StatusBadge
                variant={MEETING_STATUS_VARIANT[meeting.status] ?? "neutral"}
                label={meeting.status}
              />
            </div>
            <h1 className="text-2xl font-medium text-white tracking-tight">
              {meeting.title}
            </h1>
          </div>

          {meeting.status === "draft" && (
            <button
              onClick={() => publishMutation.mutate()}
              disabled={publishMutation.isPending}
              className="px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors disabled:opacity-50"
            >
              {publishMutation.isPending ? "Publishing..." : "Publish Minutes"}
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-6 mt-6 pt-6 border-t border-[#1A1A1A]">
          <div className="flex items-center gap-2 text-sm text-[#E1E1E1]">
            <Calendar className="h-4 w-4 text-[#4A5568]" />
            {new Date(meeting.date).toLocaleDateString()}
          </div>
          {(meeting.startTime || meeting.endTime) && (
            <div className="flex items-center gap-2 text-sm text-[#E1E1E1]">
              <Clock className="h-4 w-4 text-[#4A5568]" />
              {meeting.startTime}{" "}
              {meeting.endTime ? `- ${meeting.endTime}` : ""}
            </div>
          )}
          {meeting.location && (
            <div className="flex items-center gap-2 text-sm text-[#E1E1E1]">
              <MapPin className="h-4 w-4 text-[#4A5568]" />
              {meeting.location}
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-[#1A1A1A]">
        <button
          onClick={() => setActiveTab("notes")}
          className={`flex items-center gap-2 px-6 py-3 text-sm font-medium transition-all duration-300 border-b-2 ${
            activeTab === "notes"
              ? "text-[#A68B5B] border-[#A68B5B]"
              : "text-[#718096] border-transparent hover:text-white"
          }`}
        >
          <FileText className="h-4 w-4" />
          Agenda & Notes
        </button>
        <button
          onClick={() => setActiveTab("attendees")}
          className={`flex items-center gap-2 px-6 py-3 text-sm font-medium transition-all duration-300 border-b-2 ${
            activeTab === "attendees"
              ? "text-[#A68B5B] border-[#A68B5B]"
              : "text-[#718096] border-transparent hover:text-white"
          }`}
        >
          <Users className="h-4 w-4" />
          Attendees ({meeting.attendees?.length || 0})
        </button>
        <button
          onClick={() => setActiveTab("actions")}
          className={`flex items-center gap-2 px-6 py-3 text-sm font-medium transition-all duration-300 border-b-2 ${
            activeTab === "actions"
              ? "text-[#A68B5B] border-[#A68B5B]"
              : "text-[#718096] border-transparent hover:text-white"
          }`}
        >
          <ListTodo className="h-4 w-4" />
          Action Items ({meeting.actionItems?.length || 0})
        </button>
      </div>

      {/* Notes Tab */}
      {activeTab === "notes" && (
        <div className="space-y-6">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A]">
            <div className="p-4 border-b border-[#1A1A1A] flex justify-between items-center">
              <h3 className="text-sm font-medium text-white uppercase tracking-wider">
                Agenda
              </h3>
              {meeting.status === "draft" && (
                <button
                  onClick={handleSaveNotes}
                  className="text-xs text-[#A68B5B] hover:text-white transition-colors"
                >
                  Save
                </button>
              )}
            </div>
            <div className="p-4">
              {meeting.status === "draft" ? (
                <textarea
                  className="w-full h-32 bg-transparent text-sm text-[#E1E1E1] focus:outline-none resize-none placeholder-[#4A5568]"
                  placeholder="Enter meeting agenda..."
                  defaultValue={meeting.agenda || ""}
                  onChange={(e) =>
                    setNotesForm({ ...notesForm, agenda: e.target.value })
                  }
                />
              ) : (
                <p className="text-sm text-[#E1E1E1] whitespace-pre-line">
                  {meeting.agenda || (
                    <span className="text-[#4A5568] italic">
                      No agenda provided.
                    </span>
                  )}
                </p>
              )}
            </div>
          </div>

          <div className="bg-[#0A0A0A] border border-[#1A1A1A]">
            <div className="p-4 border-b border-[#1A1A1A] flex justify-between items-center">
              <h3 className="text-sm font-medium text-white uppercase tracking-wider">
                Meeting Notes
              </h3>
              {meeting.status === "draft" && (
                <button
                  onClick={handleSaveNotes}
                  className="text-xs text-[#A68B5B] hover:text-white transition-colors"
                >
                  Save
                </button>
              )}
            </div>
            <div className="p-4">
              {meeting.status === "draft" ? (
                <textarea
                  className="w-full h-64 bg-transparent text-sm text-[#E1E1E1] focus:outline-none resize-none placeholder-[#4A5568]"
                  placeholder="Enter meeting notes and discussion points..."
                  defaultValue={meeting.notes || ""}
                  onChange={(e) =>
                    setNotesForm({ ...notesForm, notes: e.target.value })
                  }
                />
              ) : (
                <p className="text-sm text-[#E1E1E1] whitespace-pre-line">
                  {meeting.notes || (
                    <span className="text-[#4A5568] italic">
                      No notes recorded.
                    </span>
                  )}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Attendees Tab */}
      {activeTab === "attendees" && (
        <div className="bg-[#0A0A0A] border border-[#1A1A1A]">
          <div className="p-4 border-b border-[#1A1A1A] flex items-center justify-between">
            <h3 className="text-sm font-medium text-white uppercase tracking-wider">
              Attendee Roll Call
            </h3>
            {meeting.status === "draft" && (
              <button
                onClick={() => setShowAddAttendee(true)}
                className="flex items-center gap-2 px-3 py-1.5 border border-[#A68B5B] text-[#A68B5B] text-[10px] font-medium uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-colors"
              >
                <Plus className="h-3 w-3" />
                Add Attendee
              </button>
            )}
          </div>
          {!meeting.attendees || meeting.attendees.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#4A5568]">
              No attendees logged.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-[#111111] border-b border-[#1A1A1A] text-[#4A5568]">
                <tr>
                  <th className="px-6 py-3 font-medium uppercase text-xs">
                    Name
                  </th>
                  <th className="px-6 py-3 font-medium uppercase text-xs">
                    Company/Role
                  </th>
                  <th className="px-6 py-3 font-medium uppercase text-xs text-center">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1A1A]">
                {meeting.attendees.map((a: MeetingAttendee, i) => (
                  <tr
                    key={i}
                    className="hover:bg-[#111111]/[0.02] transition-colors"
                  >
                    <td className="px-6 py-4 text-white font-medium">
                      {a.name}
                    </td>
                    <td className="px-6 py-4 text-[#718096]">
                      {a.company} {a.role ? `(${a.role})` : ""}
                    </td>
                    <td className="px-6 py-4 text-center">
                      <button
                        onClick={() => toggleAttendeePresence(i)}
                        disabled={meeting.status !== "draft"}
                        className={`inline-flex items-center gap-1 text-xs uppercase tracking-wider transition-colors ${
                          a.isPresent
                            ? "text-[#4A9079] hover:text-[#4A9079]/80"
                            : "text-[#9E534F] hover:text-[#9E534F]/80"
                        } disabled:cursor-default`}
                      >
                        {a.isPresent ? (
                          <>
                            <CheckCircle className="h-3.5 w-3.5" /> Present
                          </>
                        ) : (
                          "Absent"
                        )}
                      </button>
                    </td>
                    <td className="px-6 py-4 text-right">
                      {meeting.status === "draft" && (
                        <button
                          onClick={() => handleRemoveAttendee(i)}
                          className="text-[#4A5568] hover:text-[#9E534F] transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Action Items Tab */}
      {activeTab === "actions" && (
        <div className="space-y-4">
          <div className="flex justify-between items-end mb-4">
            <h3 className="text-sm font-medium text-white uppercase tracking-wider">
              Open Action Items
            </h3>
            {meeting.status !== "approved" && (
              <button
                onClick={() => setShowAddAction(true)}
                className="flex items-center gap-2 px-4 py-2 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-colors"
              >
                <Plus className="h-3 w-3" />
                Add Action Item
              </button>
            )}
          </div>

          {!meeting.actionItems || meeting.actionItems.length === 0 ? (
            <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-12 text-center text-sm text-[#4A5568]">
              No action items assigned for this meeting.
            </div>
          ) : (
            <div className="grid gap-3">
              {meeting.actionItems.map((item: MeetingActionItem) => (
                <div
                  key={item.id}
                  className="bg-[#0A0A0A] border border-[#1A1A1A] p-5 flex items-start gap-4 hover:border-[#2A2A2A] transition-colors"
                >
                  <div className="mt-1">
                    <select
                      value={item.status}
                      onChange={(e) =>
                        updateActionMutation.mutate({
                          actionId: item.id,
                          data: { status: e.target.value },
                        })
                      }
                      className={`text-xs uppercase font-medium tracking-wider outline-none cursor-pointer border-none bg-transparent ${
                        item.status === "completed"
                          ? "text-[#4A9079]"
                          : item.status === "in_progress"
                            ? "text-[#A68B5B]"
                            : "text-[#718096]"
                      }`}
                    >
                      <option value="open">Open</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>

                  <div className="flex-1">
                    <p
                      className={`text-sm ${item.status === "completed" ? "text-[#4A5568] line-through" : "text-[#E1E1E1]"}`}
                    >
                      {item.description}
                    </p>
                    <div className="flex items-center gap-4 mt-3 text-xs">
                      {item.assigneeName && (
                        <span className="text-[#A68B5B] bg-[#A68B5B]/10 px-2 py-0.5 rounded-sm">
                          {item.assigneeName}
                        </span>
                      )}
                      <span
                        className={`uppercase tracking-wider ${item.priority === "high" ? "text-[#9E534F]" : "text-[#718096]"}`}
                      >
                        {item.priority} Priority
                      </span>
                      {item.completedAt && (
                        <span className="text-[#4A9079]">
                          Done {new Date(item.completedAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      if (confirm("Delete this action item?"))
                        deleteActionMutation.mutate(item.id);
                    }}
                    className="p-2 text-[#4A5568] hover:text-[#9E534F] transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Attendee Modal */}
      {showAddAttendee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-md">
            <div className="px-6 py-4 border-b border-[#1A1A1A] flex justify-between items-center">
              <h2 className="text-white font-medium">Add Attendee</h2>
              <button
                onClick={() => setShowAddAttendee(false)}
                className="text-[#4A5568] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={attendeeForm.name}
                  onChange={(e) =>
                    setAttendeeForm({ ...attendeeForm, name: e.target.value })
                  }
                  className="w-full px-4 py-2 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B]"
                  placeholder="e.g. Michael Scott"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Company
                  </label>
                  <input
                    type="text"
                    value={attendeeForm.company}
                    onChange={(e) =>
                      setAttendeeForm({
                        ...attendeeForm,
                        company: e.target.value,
                      })
                    }
                    className="w-full px-4 py-2 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B]"
                    placeholder="e.g. Dunder Mifflin"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Role
                  </label>
                  <input
                    type="text"
                    value={attendeeForm.role}
                    onChange={(e) =>
                      setAttendeeForm({ ...attendeeForm, role: e.target.value })
                    }
                    className="w-full px-4 py-2 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B]"
                    placeholder="e.g. Manager"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Email Address
                </label>
                <input
                  type="email"
                  value={attendeeForm.email}
                  onChange={(e) =>
                    setAttendeeForm({ ...attendeeForm, email: e.target.value })
                  }
                  className="w-full px-4 py-2 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B]"
                  placeholder="mscott@dundermifflin.com"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-[#1A1A1A]">
              <button
                onClick={() => setShowAddAttendee(false)}
                className="px-4 py-2 text-xs text-[#718096] hover:text-white uppercase tracking-wider"
              >
                Cancel
              </button>
              <button
                onClick={handleAddAttendee}
                disabled={!attendeeForm.name}
                className="px-5 py-2 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider disabled:opacity-50"
              >
                Add Attendee
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Action Modal */}
      {showAddAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-lg">
            <div className="px-6 py-4 border-b border-[#1A1A1A] flex justify-between items-center">
              <h2 className="text-white font-medium">Add Action Item</h2>
              <button
                onClick={() => setShowAddAction(false)}
                className="text-[#4A5568] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Description *
                </label>
                <textarea
                  value={actionForm.description}
                  onChange={(e) =>
                    setActionForm({
                      ...actionForm,
                      description: e.target.value,
                    })
                  }
                  rows={3}
                  className="w-full px-4 py-2 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] resize-none"
                  placeholder="What needs to be done..."
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Assignee Name
                  </label>
                  <input
                    type="text"
                    value={actionForm.assigneeName}
                    onChange={(e) =>
                      setActionForm({
                        ...actionForm,
                        assigneeName: e.target.value,
                      })
                    }
                    className="w-full px-4 py-2 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B]"
                    placeholder="e.g. John Doe (Subcontractor)"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Priority
                  </label>
                  <select
                    value={actionForm.priority}
                    onChange={(e) =>
                      setActionForm({
                        ...actionForm,
                        priority: e.target.value as ActionItemPriority,
                      })
                    }
                    className="w-full px-4 py-2 bg-[#111111] border border-[#1A1A1A] text-white text-sm uppercase focus:outline-none focus:border-[#A68B5B]"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-[#1A1A1A]">
              <button
                onClick={() => setShowAddAction(false)}
                className="px-4 py-2 text-xs text-[#718096] hover:text-white uppercase tracking-wider"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateAction}
                disabled={
                  !actionForm.description || addActionMutation.isPending
                }
                className="px-5 py-2 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider disabled:opacity-50"
              >
                {addActionMutation.isPending ? "Adding..." : "Add Item"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
