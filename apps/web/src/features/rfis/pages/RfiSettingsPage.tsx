import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { AxiosError } from "axios";
import { useParams } from "react-router-dom";
import { rfiApi, api } from "@/lib/api";
import {
  Settings,
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  GitMerge,
  Search,
} from "lucide-react";

interface RoutingRule {
  id: string;
  projectId: string;
  specSection: string;
  assigneeId: string;
  defaultBallInCourt: string;
  assignee?: { id: string; name: string; email: string };
}

interface Contact {
  id: string;
  type: string;
  name: string;
  role: string;
}

export function RfiSettingsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [isAdding, setIsAdding] = useState(false);

  // Form State
  const [newSpecSection, setNewSpecSection] = useState("");
  const [newAssigneeId, setNewAssigneeId] = useState("");
  const [newBallInCourt, setNewBallInCourt] = useState("architect");
  const [error, setError] = useState<string | null>(null);

  const { data: rulesData, isLoading: isLoadingRules } = useQuery<{
    data: RoutingRule[];
  }>({
    queryKey: ["rfi-routing-rules", projectId],
    queryFn: () => rfiApi.getRoutingRules(projectId!).then((res) => res.data),
    enabled: !!projectId,
  });

  const { data: contactsData } = useQuery({
    queryKey: ["directory", projectId],
    queryFn: () =>
      api.get(`/directory/projects/${projectId}`).then((res) => res.data),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: {
      specSection: string;
      assigneeId: string;
      defaultBallInCourt: string;
    }) => rfiApi.createRoutingRule(projectId!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["rfi-routing-rules", projectId],
      });
      setIsAdding(false);
      setNewSpecSection("");
      setNewAssigneeId("");
      setError(null);
    },
    onError: (err: AxiosError<{ error?: string }>) => {
      setError(err.response?.data?.error || "Failed to create rule");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (ruleId: string) =>
      rfiApi.deleteRoutingRule(projectId!, ruleId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["rfi-routing-rules", projectId],
      });
    },
  });

  const rules = rulesData?.data || [];
  // Filter for team members or anyone that can be assigned (we'll just use all for flexibility, or filter by team_member)
  const contacts: Contact[] = contactsData?.data || [];
  const assignableUsers = contacts.filter(
    (c) => c.type === "team_member" || c.type === "project_contact",
  );

  const filteredRules = rules.filter(
    (r) =>
      r.specSection.toLowerCase().includes(search.toLowerCase()) ||
      r.assignee?.name?.toLowerCase().includes(search.toLowerCase()),
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpecSection || !newAssigneeId) {
      setError("Spec Section and Assignee are required");
      return;
    }
    createMutation.mutate({
      specSection: newSpecSection,
      assigneeId: newAssigneeId,
      defaultBallInCourt: newBallInCourt,
    });
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-3">
            Project Configuration
          </p>
          <h1 className="text-3xl font-medium text-white tracking-tight flex items-center gap-3">
            <Settings className="h-6 w-6 text-[#A68B5B]" />
            RFI Routing Rules
          </h1>
          <p className="text-sm text-[#4A5568] mt-2 max-w-2xl">
            Configure auto-assignment for RFIs based on their Specification
            Section. When a new RFI is submitted without an explicit assignee,
            it will be automatically routed according to these rules using
            prefix matching.
          </p>
        </div>
        {!isAdding && (
          <button
            onClick={() => setIsAdding(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#8A7048] transition-colors duration-300"
          >
            <Plus className="h-4 w-4" />
            Add Rule
          </button>
        )}
      </div>

      {isAdding && (
        <div className="bg-[#111111] border border-[#2A2A2A] p-6 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-medium text-white flex items-center gap-2">
              <GitMerge className="h-5 w-5 text-[#A68B5B]" />
              New Routing Rule
            </h3>
            <button
              onClick={() => setIsAdding(false)}
              className="text-[#4A5568] hover:text-white transition-colors"
            >
              Cancel
            </button>
          </div>

          {error && (
            <div className="mb-6 p-4 bg-[#9E534F]/10 border border-[#9E534F]/20 flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-[#9E534F] shrink-0 mt-0.5" />
              <p className="text-sm text-[#9E534F]">{error}</p>
            </div>
          )}

          <form
            onSubmit={handleCreate}
            className="grid grid-cols-1 md:grid-cols-3 gap-6"
          >
            <div>
              <label className="block text-xs font-medium tracking-wider text-[#4A5568] uppercase mb-2">
                Spec Section Prefix
              </label>
              <input
                type="text"
                value={newSpecSection}
                onChange={(e) => setNewSpecSection(e.target.value)}
                placeholder="e.g. 03 or 03 30 00"
                className="w-full bg-[#0A0A0A] border border-[#2A2A2A] text-white px-4 py-2.5 focus:outline-none focus:border-[#A68B5B] transition-colors text-sm"
              />
              <p className="text-xs text-[#4A5568] mt-2">
                Matches any RFI starting with this value.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium tracking-wider text-[#4A5568] uppercase mb-2">
                Default Assignee
              </label>
              <select
                value={newAssigneeId}
                onChange={(e) => setNewAssigneeId(e.target.value)}
                className="w-full bg-[#0A0A0A] border border-[#2A2A2A] text-white px-4 py-2.5 focus:outline-none focus:border-[#A68B5B] transition-colors text-sm appearance-none"
              >
                <option value="">Select Assignee...</option>
                {assignableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role || u.type})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium tracking-wider text-[#4A5568] uppercase mb-2">
                Ball In Court Role
              </label>
              <select
                value={newBallInCourt}
                onChange={(e) => setNewBallInCourt(e.target.value)}
                className="w-full bg-[#0A0A0A] border border-[#2A2A2A] text-white px-4 py-2.5 focus:outline-none focus:border-[#A68B5B] transition-colors text-sm appearance-none"
              >
                <option value="architect">Architect</option>
                <option value="engineer">Engineer</option>
                <option value="consultant">Consultant</option>
                <option value="contractor">Contractor</option>
                <option value="owner">Owner</option>
              </select>
            </div>

            <div className="md:col-span-3 flex justify-end mt-2">
              <button
                type="submit"
                disabled={createMutation.isPending}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#8A7048] transition-colors duration-300 disabled:opacity-50"
              >
                {createMutation.isPending ? "Saving..." : "Save Rule"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rules List */}
      <div className="bg-[#111111] border border-[#2A2A2A]">
        <div className="p-4 border-b border-[#2A2A2A] flex justify-between items-center bg-[#0A0A0A]">
          <h2 className="text-sm font-medium text-white tracking-wide uppercase">
            Active Rules
          </h2>
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A5568]" />
            <input
              type="text"
              placeholder="Search rules..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 bg-[#111111] border border-[#2A2A2A] text-white focus:outline-none focus:border-[#A68B5B] transition-colors placeholder-[#4A5568] text-xs"
            />
          </div>
        </div>

        {isLoadingRules ? (
          <div className="p-12 text-center text-[#4A5568]">
            Loading rules...
          </div>
        ) : filteredRules.length === 0 ? (
          <div className="p-16 text-center flex flex-col items-center">
            <div className="h-12 w-12 rounded-full bg-[#1A1A1A] flex items-center justify-center mb-4">
              <GitMerge className="h-6 w-6 text-[#4A5568]" />
            </div>
            <p className="text-[#E1E1E1] font-medium mb-1">
              No Routing Rules Found
            </p>
            <p className="text-sm text-[#4A5568]">
              {search
                ? "No rules match your search criteria."
                : "Create your first rule to automate RFI assignments."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#2A2A2A]">
            {filteredRules.map((rule) => (
              <div
                key={rule.id}
                className="p-4 sm:p-6 hover:bg-[#1A1A1A] transition-colors flex flex-col sm:flex-row justify-between sm:items-center gap-4 group"
              >
                <div className="flex items-start gap-4">
                  <div className="mt-1 h-8 w-8 rounded bg-[#2A2A2A] flex items-center justify-center shrink-0">
                    <span className="text-xs font-mono text-[#A68B5B]">
                      {rule.specSection.substring(0, 2)}
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center gap-3 mb-1">
                      <span className="text-sm font-mono text-white bg-[#0A0A0A] px-2 py-0.5 border border-[#2A2A2A]">
                        {rule.specSection}
                      </span>
                      <span className="text-xs tracking-wider text-[#4A5568] uppercase flex items-center gap-1">
                        <ArrowRight className="h-3 w-3" />
                        {rule.defaultBallInCourt}
                      </span>
                    </div>
                    <p className="text-sm text-[#E1E1E1] flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[#4A9079]" />
                      Assigned to {rule.assignee?.name || "Unknown"}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => {
                    if (
                      window.confirm(
                        "Are you sure you want to delete this rule?",
                      )
                    ) {
                      deleteMutation.mutate(rule.id);
                    }
                  }}
                  className="p-2 text-[#4A5568] hover:text-[#9E534F] hover:bg-[#9E534F]/10 transition-colors opacity-0 group-hover:opacity-100"
                  title="Delete Rule"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ArrowRight(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}
