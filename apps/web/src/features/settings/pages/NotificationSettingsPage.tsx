import { Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Mail,
  Users,
  Database,
  RotateCcw,
  CheckCircle2,
  Clock,
  Inbox,
  AlertTriangle,
  FileText,
  Briefcase,
  MessagesSquare,
} from "lucide-react";
import { toast } from "sonner";
import { notificationsApi } from "@/lib/api";
import { notificationKeys } from "@/lib/query-keys";
import type {
  NotificationDigestFrequency,
  UpdateNotificationPreferenceInput,
} from "@pillar/shared";

export function NotificationSettingsPage() {
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery({
    queryKey: notificationKeys.preferences(),
    queryFn: () => notificationsApi.preferences(),
  });

  const preferences = data?.data?.data;

  const updateMutation = useMutation({
    mutationFn: (updates: UpdateNotificationPreferenceInput) =>
      notificationsApi.updatePreferences(updates),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: notificationKeys.preferences(),
      });
      toast.success("Preferences updated", {
        description: "Your notification settings have been saved.",
      });
    },
    onError: () => {
      toast.error("Failed to update preferences", {
        description: "Please check your network connection and try again.",
      });
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => notificationsApi.resetPreferences(),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: notificationKeys.preferences(),
      });
      toast.success("Preferences reset", {
        description: "Notification settings have been restored to defaults.",
      });
    },
    onError: () => {
      toast.error("Failed to reset preferences", {
        description: "Please try again.",
      });
    },
  });

  const handleToggle = (
    key: keyof UpdateNotificationPreferenceInput,
    value: boolean,
  ) => {
    updateMutation.mutate({ [key]: value });
  };

  const handleFrequencyChange = (frequency: NotificationDigestFrequency) => {
    updateMutation.mutate({ digestFrequency: frequency });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 p-6">
      {/* Header */}
      <div>
        <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-3">
          Administration & Settings
        </p>
        <h1 className="text-3xl font-medium text-white tracking-tight">
          Notification Preferences
        </h1>
        <p className="text-sm text-[#4A5568] mt-1">
          Configure how, where, and how frequently you receive project updates
          and field ops alerts.
        </p>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex items-center gap-3 border-b border-[#1A1A1A] pb-4">
        <Link
          to="/settings/notifications"
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider bg-[#A68B5B]/10 text-[#A68B5B] border border-[#A68B5B]/30 rounded transition-colors"
        >
          <Bell className="h-3.5 w-3.5" />
          Notifications
        </Link>
        <Link
          to="/settings/team"
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium uppercase tracking-wider text-[#718096] hover:text-white border border-transparent hover:border-[#1A1A1A] rounded transition-colors"
        >
          <Users className="h-3.5 w-3.5" />
          Team Settings
        </Link>
        <Link
          to="/settings/erp"
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium uppercase tracking-wider text-[#718096] hover:text-white border border-transparent hover:border-[#1A1A1A] rounded transition-colors"
        >
          <Database className="h-3.5 w-3.5" />
          ERP Integrations
        </Link>
      </div>

      {isLoading ? (
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-12 text-center text-[#718096]">
          <div className="w-8 h-8 rounded-full border-2 border-[#A68B5B] border-t-transparent animate-spin mx-auto mb-3" />
          Loading notification preferences...
        </div>
      ) : isError || !preferences ? (
        <div className="bg-[#0A0A0A] border border-[#9E534F]/30 p-6 rounded text-center">
          <AlertTriangle className="h-8 w-8 text-[#D4796E] mx-auto mb-2" />
          <h3 className="text-white font-medium">Failed to load preferences</h3>
          <p className="text-xs text-[#718096] mt-1 mb-4">
            An error occurred while fetching your preferences from the server.
          </p>
          <button
            onClick={() =>
              queryClient.invalidateQueries({
                queryKey: notificationKeys.preferences(),
              })
            }
            className="px-4 py-1.5 text-xs uppercase tracking-wider font-semibold bg-[#111] border border-[#1A1A1A] text-white hover:border-[#A68B5B] transition-colors"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Section 1: Delivery Channels */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6 rounded relative overflow-hidden">
            <h2 className="text-sm font-medium text-white tracking-wide uppercase flex items-center gap-2 mb-4">
              <Inbox className="h-4 w-4 text-[#A68B5B]" />
              Delivery Channels
            </h2>
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-[#111111]/40 border border-[#1A1A1A] rounded">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-white">
                      In-App Notification Feed
                    </span>
                    {preferences.inAppEnabled && (
                      <span className="flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider text-[#4A9079] bg-[#4A9079]/10 px-2 py-0.5 rounded">
                        <CheckCircle2 className="h-3 w-3" /> Active
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#718096] mt-1">
                    Receive real-time badges, desktop notifications, and stream
                    updates inside the app.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.inAppEnabled}
                    onChange={(e) =>
                      handleToggle("inAppEnabled", e.target.checked)
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[#1A1A1A] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[#718096] peer-checked:after:bg-[#0A0A0A] after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#A68B5B]" />
                </label>
              </div>

              <div className="flex items-center justify-between p-4 bg-[#111111]/40 border border-[#1A1A1A] rounded">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-white">
                      Email Notifications
                    </span>
                    {preferences.emailEnabled && (
                      <span className="flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider text-[#4A9079] bg-[#4A9079]/10 px-2 py-0.5 rounded">
                        <CheckCircle2 className="h-3 w-3" /> Enabled
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#718096] mt-1">
                    Dispatch event summaries and urgent notifications to your
                    primary email address.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.emailEnabled}
                    onChange={(e) =>
                      handleToggle("emailEnabled", e.target.checked)
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[#1A1A1A] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[#718096] peer-checked:after:bg-[#0A0A0A] after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#A68B5B]" />
                </label>
              </div>
            </div>
          </div>

          {/* Section 2: Email Digest Frequency */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6 rounded relative overflow-hidden">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-medium text-white tracking-wide uppercase flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#A68B5B]" />
                Email Digest Frequency
              </h2>
              <span className="text-xs text-[#718096] tabular-nums">
                Current:{" "}
                <strong className="text-white uppercase">
                  {preferences.digestFrequency}
                </strong>
              </span>
            </div>
            <p className="text-xs text-[#718096] mb-4">
              Select how often non-urgent alerts should be compiled and sent to
              your email inbox.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                {
                  id: "immediate" as const,
                  title: "Immediate (Real-Time)",
                  desc: "Send emails as events and assignments occur",
                },
                {
                  id: "daily" as const,
                  title: "Daily Summary Digest",
                  desc: "Bundle unread events once per day at 8:00 AM",
                },
                {
                  id: "weekly" as const,
                  title: "Weekly Summary Digest",
                  desc: "Consolidate week events on Monday mornings",
                },
                {
                  id: "none" as const,
                  title: "None (Off)",
                  desc: "Do not send scheduled digest summaries",
                },
              ].map((freq) => {
                const selected = preferences.digestFrequency === freq.id;
                return (
                  <button
                    key={freq.id}
                    onClick={() => handleFrequencyChange(freq.id)}
                    className={`p-4 text-left border rounded transition-all flex flex-col justify-between ${
                      selected
                        ? "border-[#A68B5B] bg-[#A68B5B]/5 shadow-sm"
                        : "border-[#1A1A1A] bg-[#111111]/30 hover:border-[#2A2A2A]"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span
                        className={`text-sm font-medium ${selected ? "text-[#A68B5B]" : "text-white"}`}
                      >
                        {freq.title}
                      </span>
                      <div
                        className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                          selected
                            ? "border-[#A68B5B] bg-[#A68B5B]"
                            : "border-[#4A5568]"
                        }`}
                      >
                        {selected && (
                          <div className="w-1.5 h-1.5 rounded-full bg-[#0A0A0A]" />
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-[#718096]">{freq.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 3: Event Subscriptions */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6 rounded relative overflow-hidden">
            <h2 className="text-sm font-medium text-white tracking-wide uppercase flex items-center gap-2 mb-4">
              <Mail className="h-4 w-4 text-[#A68B5B]" />
              Event Subscriptions
            </h2>
            <p className="text-xs text-[#718096] mb-4">
              Fine-tune notifications for specific operational actions and field
              requests.
            </p>

            <div className="space-y-3">
              {[
                {
                  key: "notifyTaskAssigned" as const,
                  icon: Briefcase,
                  title: "Task Assignments & Status Changes",
                  desc: "When a new work package or schedule task is assigned to you",
                },
                {
                  key: "notifyRfiAssigned" as const,
                  icon: FileText,
                  title: "RFI Assignments",
                  desc: "When an RFI question is directed to you for response",
                },
                {
                  key: "notifyRfiResponse" as const,
                  icon: MessagesSquare,
                  title: "RFI Responses & Answers",
                  desc: "When an official answer or clarification is submitted on your RFI",
                },
                {
                  key: "notifyProjectUpdates" as const,
                  icon: Bell,
                  title: "Project Bulletins & Portfolio Updates",
                  desc: "When team managers post major progress milestones or site announcements",
                },
              ].map((item) => {
                const checked = Boolean(preferences[item.key]);
                const Icon = item.icon;
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between p-4 bg-[#111111]/30 border border-[#1A1A1A] rounded hover:border-[#222] transition-colors"
                  >
                    <div className="flex items-start gap-3">
                      <div className="p-2 bg-[#1A1A1A] rounded text-[#A68B5B] mt-0.5">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <span className="text-sm font-medium text-white">
                          {item.title}
                        </span>
                        <p className="text-xs text-[#718096] mt-0.5">
                          {item.desc}
                        </p>
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          handleToggle(item.key, e.target.checked)
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-[#1A1A1A] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[#718096] peer-checked:after:bg-[#0A0A0A] after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#A68B5B]" />
                    </label>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Reset & Help Footer */}
          <div className="flex items-center justify-between pt-4 border-t border-[#1A1A1A]">
            <p className="text-xs text-[#4A5568]">
              Preferences are automatically saved per tenant workspace.
            </p>
            <button
              onClick={() => resetMutation.mutate()}
              disabled={resetMutation.isPending}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#111] border border-[#1A1A1A] hover:border-[#9E534F]/40 text-[#718096] hover:text-[#D4796E] text-xs uppercase font-semibold tracking-wider transition-colors duration-200 rounded"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Defaults
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
