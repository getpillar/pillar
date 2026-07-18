import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { CreateToolBoxTalkInput } from "@pillar/shared";
import {
  Plus,
  BookOpen,
  Users,
  Clock,
  CheckCircle,
  PlayCircle,
  Calendar,
  FileText,
} from "lucide-react";
import { toolBoxTalkApi } from "@/lib/api";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { complianceKeys } from "@/lib/query-keys";

import type { LucideIcon } from "lucide-react";

interface ToolBoxTalkItem {
  id: string;
  talkNumber: string;
  title: string;
  topic: string;
  status: string;
  scheduledDate: string;
  durationMins: number;
  attendeeCount: number;
  conductedBy?: string | null;
}

const statusConfig: Record<
  string,
  { icon: LucideIcon; color: string; label: string }
> = {
  scheduled: {
    icon: Calendar,
    color: "bg-blue-100 text-[#8E7548]",
    label: "Scheduled",
  },
  in_progress: {
    icon: PlayCircle,
    color: "bg-amber-100 text-amber-400",
    label: "In Progress",
  },
  completed: {
    icon: CheckCircle,
    color: "bg-green-950/20 text-green-400",
    label: "Completed",
  },
  cancelled: {
    icon: Clock,
    color: "bg-[#1A1A1A] text-[#E1E1E1]",
    label: "Cancelled",
  },
};

export function ToolBoxTalksPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [showCreate, setShowCreate] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: complianceKeys.toolBoxTalks(projectId),
    queryFn: () => toolBoxTalkApi.getByProject(projectId!),
    enabled: !!projectId,
  });

  const { data: templatesData } = useQuery({
    queryKey: complianceKeys.toolBoxTalkTemplates(),
    queryFn: () => toolBoxTalkApi.getTemplates(),
  });

  const createFromTemplateMutation = useMutation({
    mutationFn: (variables: { topic: string; data: CreateToolBoxTalkInput }) =>
      toolBoxTalkApi.createFromTemplate(variables.topic, variables.data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: complianceKeys.toolBoxTalks(),
      });
      setShowCreate(false);
    },
  });

  const talks = data?.data?.data || [];
  const templates = templatesData?.data?.data || [];

  if (!projectId) {
    return (
      <div className="p-6 text-center text-[#718096]">
        Please select a project to view Tool-Box Talks.
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold text-white">Tool-Box Talks</h2>
          <p className="text-sm text-[#718096]">
            Schedule and manage safety meetings
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#A68B5B] text-white font-medium rounded-lg hover:bg-[#A68B5B]/90"
        >
          <Plus className="h-5 w-5" />
          Schedule Talk
        </button>
      </div>

      {isLoading ? (
        <TableSkeleton columns={5} rows={4} />
      ) : talks.length === 0 ? (
        <div className="text-center py-12 bg-[#111111] rounded border border-[#1A1A1A]">
          <BookOpen className="h-12 w-12 text-[#4A5568] mx-auto mb-4" />
          <h3 className="font-medium text-white">No Tool-Box Talks</h3>
          <p className="text-[#718096]">
            Schedule a new safety meeting to get started.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {talks.map((talk: ToolBoxTalkItem) => {
            const config = statusConfig[talk.status] || statusConfig.scheduled;
            const StatusIcon = config.icon;

            return (
              <div
                key={talk.id}
                className="bg-[#111111] rounded border border-[#1A1A1A] p-5 hover:shadow-md transition-shadow"
              >
                <div className="flex justify-between items-start mb-4">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium ${config.color}`}
                  >
                    <StatusIcon className="h-3.5 w-3.5" />
                    {config.label}
                  </span>
                  <span className="text-sm font-medium text-[#718096] bg-[#1A1A1A] px-2 py-1 rounded">
                    {talk.talkNumber}
                  </span>
                </div>

                <h3 className="font-bold text-white text-lg mb-1 line-clamp-2">
                  {talk.title}
                </h3>
                <p className="text-sm text-[#718096] mb-4 capitalize">
                  Topic: {talk.topic.replace(/_/g, " ")}
                </p>

                <div className="grid grid-cols-2 gap-y-3 gap-x-2 text-sm text-[#718096] mt-auto pt-4 border-t border-[#1A1A1A]">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-[#4A5568]" />
                    {new Date(talk.scheduledDate).toLocaleDateString()}
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[#4A5568]" />
                    {talk.durationMins} mins
                  </div>
                  <div className="flex items-center gap-2 col-span-2">
                    <Users className="h-4 w-4 text-[#4A5568]" />
                    {talk.attendeeCount} Attendees
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Schedule from Template Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-[#111111] rounded w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-white mb-4">
              Schedule Tool-Box Talk
            </h2>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const topic = formData.get("templateTopic") as string;
                if (!topic) return;

                createFromTemplateMutation.mutate({
                  topic,
                  data: {
                    projectId,
                    scheduledDate: new Date(
                      formData.get("scheduledDate") as string,
                    ),
                    scheduledTime:
                      (formData.get("scheduledTime") as string) || undefined,
                    location: (formData.get("location") as string) || undefined,
                  } as unknown as CreateToolBoxTalkInput,
                });
              }}
            >
              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                    Select Topic / Template *
                  </label>
                  <select
                    name="templateTopic"
                    required
                    value={selectedTemplate}
                    onChange={(e) => setSelectedTemplate(e.target.value)}
                    className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg bg-[#0A0A0A]"
                  >
                    <option value="">-- Choose a safety topic --</option>
                    {templates.map(
                      (t: {
                        topic: string;
                        title: string;
                        durationMins: number;
                      }) => (
                        <option key={t.topic} value={t.topic}>
                          {t.title} ({t.durationMins} mins)
                        </option>
                      ),
                    )}
                  </select>
                </div>

                {selectedTemplate && (
                  <div className="bg-blue-950/40 border border-blue-100 p-4 rounded-lg flex gap-3">
                    <FileText className="h-5 w-5 text-[#A68B5B] shrink-0" />
                    <p className="text-sm text-blue-800">
                      This will automatically populate the talk with our
                      standard safety script for{" "}
                      <span className="font-semibold">
                        {
                          templates.find(
                            (t: { topic: string; title: string }) =>
                              t.topic === selectedTemplate,
                          )?.title
                        }
                      </span>
                      .
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Scheduled Date *
                    </label>
                    <input
                      name="scheduledDate"
                      type="date"
                      required
                      defaultValue={new Date().toISOString().split("T")[0]}
                      className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                      Time (Optional)
                    </label>
                    <input
                      name="scheduledTime"
                      type="time"
                      className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                    Location / Meeting Point
                  </label>
                  <input
                    name="location"
                    placeholder="e.g., Main Trailer, Jobsite Gate"
                    className="w-full px-4 py-2 border border-[#1A1A1A] rounded-lg"
                  />
                </div>
              </div>

              <div className="flex gap-3 mt-8 pt-4 border-t border-[#1A1A1A]">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="flex-1 py-2.5 border border-[#1A1A1A] rounded-lg hover:bg-[#0A0A0A] font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    createFromTemplateMutation.isPending || !selectedTemplate
                  }
                  className="flex-1 py-2.5 bg-[#A68B5B] text-white rounded-lg hover:bg-[#A68B5B]/90 disabled:opacity-50 font-medium"
                >
                  {createFromTemplateMutation.isPending
                    ? "Scheduling..."
                    : "Schedule Talk"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
