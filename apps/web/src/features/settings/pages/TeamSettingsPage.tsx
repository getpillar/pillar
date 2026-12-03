import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  UserPlus,
  Mail,
  Clock,
  RefreshCw,
  Trash2,
  Copy,
  Check,
  Link2,
  Shield,
  Users,
  Edit3,
  X,
} from "lucide-react";
import { Role, canAssignRole, canModifyMemberRole } from "@pillar/shared";
import { api } from "@/lib/api";
import { settingKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/features/auth/stores/auth.store";

interface InvitationItem {
  id: string;
  email: string;
  role: string;
  createdAt: string;
  expiresAt?: string;
  inviter?: { name: string };
}

interface MemberItem {
  id: string;
  tenantId: string;
  userId: string;
  role: string;
  permissions: string[];
  effectivePermissions: string[];
  joinedAt: string;
  user?: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string | null;
  };
}

interface InvitationLinkState {
  email: string;
  inviteUrl: string;
}

const PERMISSION_GROUPS = [
  {
    name: "Projects",
    permissions: [
      { key: "READ_PROJECTS", label: "View Projects" },
      { key: "WRITE_PROJECTS", label: "Create & Edit Projects" },
      { key: "DELETE_PROJECTS", label: "Delete Projects" },
    ],
  },
  {
    name: "Financials & Budget",
    permissions: [
      { key: "VIEW_FINANCIALS", label: "View Financials" },
      { key: "MANAGE_BUDGET", label: "Manage Budget & Transfers" },
      { key: "MANAGE_CHANGE_ORDERS", label: "Manage Change Orders" },
      { key: "MANAGE_PAYMENTS", label: "Manage Payment Applications" },
      { key: "MANAGE_BILLING", label: "Manage Billing" },
    ],
  },
  {
    name: "Field Operations",
    permissions: [
      { key: "MANAGE_RFIS", label: "Manage RFIs" },
      { key: "MANAGE_SUBMITTALS", label: "Manage Submittals" },
      { key: "MANAGE_TASKS", label: "Manage Tasks" },
    ],
  },
  {
    name: "Documents",
    permissions: [
      { key: "READ_DOCUMENTS", label: "View Documents" },
      { key: "WRITE_DOCUMENTS", label: "Upload & Manage Documents" },
    ],
  },
  {
    name: "Administration",
    permissions: [
      { key: "MANAGE_USERS", label: "Invite & Manage Users" },
      { key: "MANAGE_ROLES", label: "Assign Roles & Permissions" },
    ],
  },
];

export function TeamSettingsPage() {
  const [showInvite, setShowInvite] = useState(false);
  const [editingMember, setEditingMember] = useState<MemberItem | null>(null);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [selectedRole, setSelectedRole] = useState<string>("");
  const [latestInvite, setLatestInvite] = useState<InvitationLinkState | null>(
    null,
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const currentTenantId = useAuthStore((s) => s.currentTenantId);
  const memberships = useAuthStore((s) => s.memberships);
  const currentRole =
    memberships.find((m) => m.tenantId === currentTenantId)?.role ??
    currentUser?.currentRole;

  const assignableRoles: Role[] = [
    Role.Admin,
    Role.Manager,
    Role.Member,
    Role.Viewer,
    Role.Client,
  ].filter((role) => canAssignRole(currentRole, role));

  const { data: invitationsData, isLoading: isLoadingInvitations } = useQuery({
    queryKey: settingKeys.invitations(),
    queryFn: async (): Promise<InvitationItem[]> => {
      const response = await api.get<{ data: InvitationItem[] }>(
        "/invitations",
      );
      return response.data.data;
    },
  });

  const { data: membersData, isLoading: isLoadingMembers } = useQuery({
    queryKey: settingKeys.members(),
    queryFn: async (): Promise<MemberItem[]> => {
      const response = await api.get<{ data: MemberItem[] }>("/members");
      return response.data.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: {
      email: string;
      role: string;
    }): Promise<InvitationLinkState> => {
      const response = await api.post<{
        data: InvitationLinkState;
      }>("/invitations", data);
      return response.data.data;
    },
    onSuccess: (response: InvitationLinkState) => {
      queryClient.invalidateQueries({ queryKey: settingKeys.invitations() });
      setLatestInvite({
        email: response.email,
        inviteUrl: response.inviteUrl,
      });
      setCopiedLink(false);
      setShowInvite(false);
    },
  });

  const resendMutation = useMutation({
    mutationFn: async ({
      id,
      email,
    }: {
      id: string;
      email: string;
    }): Promise<InvitationLinkState> => {
      const response = await api.post<{
        data: Pick<InvitationLinkState, "inviteUrl">;
      }>(`/invitations/${id}/resend`);
      return {
        email,
        inviteUrl: response.data.data.inviteUrl,
      };
    },
    onSuccess: ({ email, inviteUrl }: InvitationLinkState) => {
      queryClient.invalidateQueries({ queryKey: settingKeys.invitations() });
      setLatestInvite({ email, inviteUrl });
      setCopiedLink(false);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/invitations/${id}`),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: settingKeys.invitations() }),
  });

  const updateMemberMutation = useMutation({
    mutationFn: async ({
      id,
      role,
      permissions,
    }: {
      id: string;
      role: string;
      permissions: string[];
    }) => {
      const response = await api.patch<{ data: MemberItem }>(`/members/${id}`, {
        role,
        permissions,
      });
      return response.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingKeys.members() });
      setEditingMember(null);
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/members/${id}`),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: settingKeys.members() }),
  });

  const invitations = invitationsData || [];
  const members = membersData || [];

  const roleLabels: Record<string, string> = {
    owner: "Owner",
    admin: "Admin",
    manager: "Manager",
    member: "Team Member",
    viewer: "Viewer",
    client: "Client",
  };

  const copyInviteLink = async () => {
    if (!latestInvite?.inviteUrl) return;

    try {
      await navigator.clipboard.writeText(latestInvite.inviteUrl);
      setCopiedLink(true);
    } catch {
      setCopiedLink(false);
    }
  };

  const openPermissionEditor = (member: MemberItem) => {
    setEditingMember(member);
    setSelectedRole(member.role);
    setSelectedPermissions(member.effectivePermissions || []);
  };

  const togglePermission = (key: string) => {
    setSelectedPermissions((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key],
    );
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 p-6">
      <div className="mb-8">
        <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-3">
          Administration
        </p>
        <h1 className="text-3xl font-medium text-white tracking-tight">
          Team Settings
        </h1>
        <p className="text-sm text-[#4A5568] mt-1">
          Manage team members, roles, and granular permissions
        </p>
      </div>

      {/* Active Team Members Section */}
      <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6 mb-6 leading-relaxed">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-sm font-medium text-white tracking-wide uppercase flex items-center gap-2">
              <Users className="h-4 w-4 text-[#A68B5B]" />
              Active Team Members ({members.length})
            </h2>
            <p className="text-xs text-[#718096] mt-0.5">
              Assign roles and fine-tune individual permissions for each team
              member.
            </p>
          </div>
          <button
            onClick={() => setShowInvite(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#8A7048] transition-colors duration-300"
          >
            <UserPlus className="h-4 w-4" strokeWidth={1.5} />
            Invite Member
          </button>
        </div>

        {isLoadingMembers ? (
          <div className="flex items-center justify-center py-8">
            <div className="w-8 h-8 rounded-full border-2 border-[#A68B5B] border-t-transparent animate-spin" />
          </div>
        ) : members.length === 0 ? (
          <div className="text-center py-12 border border-[#1A1A1A] bg-[#0A0A0A]">
            <Users
              className="h-10 w-10 mx-auto mb-3 text-[#2A2A2A]"
              strokeWidth={1}
            />
            <p className="text-sm text-[#4A5568]">No members found</p>
          </div>
        ) : (
          <div className="space-y-3">
            {members.map((member: MemberItem) => (
              <div
                key={member.id}
                className="flex items-center justify-between p-4 bg-[#0A0A0A] border border-[#1A1A1A] hover:border-[#2A2A2A] transition-colors duration-300"
              >
                <div className="flex items-center gap-4">
                  <div className="h-10 w-10 border border-[#1A1A1A] bg-[#111111] flex items-center justify-center text-sm font-semibold text-[#A68B5B]">
                    {member.user?.name
                      ? member.user.name.charAt(0).toUpperCase()
                      : "U"}
                  </div>
                  <div>
                    <div className="flex items-center gap-2.5">
                      <p className="font-medium text-white text-sm">
                        {member.user?.name || "Unnamed User"}
                      </p>
                      <span className="px-2 py-0.5 bg-[#1A1A1A] text-[#A68B5B] text-[10px] tracking-wider uppercase font-medium border border-[#2A2A2A]">
                        {roleLabels[member.role] || member.role}
                      </span>
                    </div>
                    <p className="text-xs text-[#718096] mt-0.5">
                      {member.user?.email} • Joined{" "}
                      {new Date(member.joinedAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right hidden sm:block">
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#A68B5B] bg-[#A68B5B]/10 px-2.5 py-1 border border-[#A68B5B]/20">
                      <Shield className="h-3 w-3" />
                      {member.role === "owner" || member.role === "admin"
                        ? "Full Access"
                        : `${member.effectivePermissions?.length || 0} permissions`}
                    </span>
                  </div>

                  {member.role !== "owner" &&
                    member.userId !== currentUser?.id &&
                    canModifyMemberRole(currentRole, member.role) && (
                      <div className="flex items-center gap-1 border-l border-[#1A1A1A] pl-3 ml-1">
                        <button
                          onClick={() => openPermissionEditor(member)}
                          className="p-1.5 text-[#718096] hover:text-[#A68B5B] hover:bg-[#1A1A1A] transition-colors"
                          title="Edit Permissions"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => {
                            if (
                              window.confirm(
                                `Are you sure you want to remove ${member.user?.name || "this user"} from the organization?`,
                              )
                            ) {
                              removeMemberMutation.mutate(member.id);
                            }
                          }}
                          className="p-1.5 text-[#718096] hover:text-red-400 hover:bg-[#1A1A1A] transition-colors"
                          title="Remove Member"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pending Invitations Section */}
      <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6 mb-6 leading-relaxed">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-sm font-medium text-white tracking-wide uppercase">
            Pending Invitations ({invitations.length})
          </h2>
        </div>

        {latestInvite && (
          <div className="mb-6 border border-[#A68B5B]/30 bg-[#A68B5B]/5 p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs tracking-[0.15em] text-[#A68B5B] uppercase mb-2">
                  Invitation Link Ready
                </p>
                <p className="text-sm text-white">{latestInvite.email}</p>
                <p className="text-xs text-[#718096] mt-1">
                  Email delivery is not wired yet, so share this link directly.
                </p>
              </div>
              <button
                onClick={copyInviteLink}
                className="inline-flex items-center gap-2 px-3 py-2 border border-[#A68B5B]/30 text-[#A68B5B] text-xs uppercase tracking-[0.1em] hover:bg-[#A68B5B]/10 transition-colors"
              >
                {copiedLink ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copiedLink ? "Copied" : "Copy Link"}
              </button>
            </div>
            <div className="mt-3 flex items-center gap-2 border border-[#1A1A1A] bg-[#111111] px-3 py-2 text-xs text-[#E1E1E1]">
              <Link2 className="h-3.5 w-3.5 text-[#A68B5B]" />
              <span className="truncate">{latestInvite.inviteUrl}</span>
            </div>
          </div>
        )}

        {isLoadingInvitations ? (
          <div className="flex items-center justify-center py-8">
            <div className="w-8 h-8 rounded-full border-2 border-[#A68B5B] border-t-transparent animate-spin" />
          </div>
        ) : invitations.length === 0 ? (
          <div className="text-center py-12 border border-[#1A1A1A] bg-[#0A0A0A]">
            <Mail
              className="h-10 w-10 mx-auto mb-3 text-[#2A2A2A]"
              strokeWidth={1}
            />
            <p className="text-sm text-[#4A5568]">No pending invitations</p>
          </div>
        ) : (
          <div className="space-y-3">
            {invitations.map((inv: InvitationItem) => (
              <div
                key={inv.id}
                className="flex items-center justify-between p-4 bg-[#0A0A0A] border border-[#1A1A1A] hover:border-[#2A2A2A] transition-colors duration-300"
              >
                <div className="flex items-center gap-4">
                  <div className="h-10 w-10 border border-[#1A1A1A] bg-[#111111] flex items-center justify-center">
                    <Mail className="h-4 w-4 text-[#A68B5B]" />
                  </div>
                  <div>
                    <p className="font-medium text-white text-sm">
                      {inv.email}
                    </p>
                    <p className="text-xs text-[#4A5568] mt-0.5">
                      {roleLabels[inv.role] || inv.role} • Invited by{" "}
                      <span className="text-[#E1E1E1]">
                        {inv.inviter?.name || "Unknown"}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5 text-xs text-[#4A5568]">
                    <Clock className="h-3 w-3" />
                    Expires {new Date(inv.expiresAt ?? "").toLocaleDateString()}
                  </span>
                  <div className="flex items-center gap-1 border-l border-[#1A1A1A] pl-3 ml-1">
                    <button
                      onClick={() =>
                        resendMutation.mutate({
                          id: inv.id,
                          email: inv.email,
                        })
                      }
                      disabled={resendMutation.isPending}
                      className="p-1.5 text-[#4A5568] hover:text-[#A68B5B] hover:bg-[#1A1A1A] transition-colors disabled:opacity-50"
                      title="Resend invitation link"
                    >
                      <RefreshCw
                        className={`h-4 w-4 ${
                          resendMutation.isPending ? "animate-spin" : ""
                        }`}
                      />
                    </button>
                    <button
                      onClick={() => deleteMutation.mutate(inv.id)}
                      disabled={deleteMutation.isPending}
                      className="p-1.5 text-[#4A5568] hover:text-red-400 hover:bg-[#1A1A1A] transition-colors disabled:opacity-50"
                      title="Cancel invitation"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Role Descriptions */}
      <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6">
        <h2 className="text-sm font-medium text-white mb-6 uppercase tracking-wide">
          Role Permissions Reference
        </h2>
        <div className="grid gap-3">
          {[
            {
              role: "admin",
              desc: "Full access to all features, can manage team, permissions, and billing",
            },
            {
              role: "manager",
              desc: "Can manage projects, budgets, change orders, and field operations",
            },
            {
              role: "member",
              desc: "Standard field member: can create and edit tasks, RFIs, submittals, and daily reports",
            },
            {
              role: "viewer",
              desc: "Read-only access to projects and documentation",
            },
            {
              role: "client",
              desc: "Limited read-only access via client portal",
            },
          ].map((item) => (
            <div
              key={item.role}
              className="flex items-center gap-4 p-4 border border-[#1A1A1A] bg-[#111111]"
            >
              <div className="w-32 flex-shrink-0">
                <span className="inline-block px-2.5 py-1 bg-[#1A1A1A] text-[#A68B5B] text-[10px] tracking-widest uppercase font-medium">
                  {roleLabels[item.role]}
                </span>
              </div>
              <p className="text-[#888888] text-sm leading-relaxed">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Permission Editor Modal */}
      {editingMember && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-2xl max-h-[90vh] overflow-y-auto p-8 shadow-2xl">
            <div className="flex items-center justify-between pb-4 mb-6 border-b border-[#1A1A1A]">
              <div>
                <h2 className="text-xl font-medium text-white flex items-center gap-2">
                  <Shield className="h-5 w-5 text-[#A68B5B]" />
                  Configure Permissions
                </h2>
                <p className="text-xs text-[#718096] mt-1">
                  Customizing access for{" "}
                  <span className="text-white font-medium">
                    {editingMember.user?.name}
                  </span>{" "}
                  ({editingMember.user?.email})
                </p>
              </div>
              <button
                onClick={() => setEditingMember(null)}
                className="text-[#718096] hover:text-white p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-6">
              <div>
                <label className="block text-xs font-medium text-[#A68B5B] uppercase tracking-wider mb-2">
                  Assigned Role
                </label>
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#2A2A2A] text-white text-sm focus:border-[#A68B5B] focus:outline-none"
                >
                  {assignableRoles.map((role) => (
                    <option key={role} value={role}>
                      {roleLabels[role] || role}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-[#718096] mt-1.5">
                  Admins always retain full access. For managers and members,
                  select granular permissions below.
                </p>
              </div>

              <div>
                <h3 className="text-xs font-medium text-[#A68B5B] uppercase tracking-wider mb-3">
                  Granular Domain Permissions
                </h3>
                <div className="space-y-4">
                  {PERMISSION_GROUPS.map((group) => (
                    <div
                      key={group.name}
                      className="border border-[#1A1A1A] bg-[#111111] p-4"
                    >
                      <h4 className="text-xs font-semibold text-white tracking-wide uppercase mb-3">
                        {group.name}
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {group.permissions.map((perm) => {
                          const isChecked = selectedPermissions.includes(
                            perm.key,
                          );
                          return (
                            <label
                              key={perm.key}
                              className="flex items-center gap-2.5 cursor-pointer text-xs text-[#E1E1E1] hover:text-white"
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => togglePermission(perm.key)}
                                className="rounded border-[#2A2A2A] bg-[#0A0A0A] text-[#A68B5B] focus:ring-0 focus:ring-offset-0 h-4 w-4 accent-[#A68B5B]"
                              />
                              <span>{perm.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-4 mt-8 pt-4 border-t border-[#1A1A1A]">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="flex-1 py-2.5 border border-[#2A2A2A] text-[#E1E1E1] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#1A1A1A] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  updateMemberMutation.mutate({
                    id: editingMember.id,
                    role: selectedRole,
                    permissions: selectedPermissions,
                  });
                }}
                disabled={updateMemberMutation.isPending}
                className="flex-1 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#8A7048] transition-colors disabled:opacity-50"
              >
                {updateMemberMutation.isPending
                  ? "Saving..."
                  : "Save Permissions"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invite Modal */}
      {showInvite && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-md p-8 shadow-2xl">
            <h2 className="text-xl font-medium text-white mb-6">
              Invite Team Member
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                createMutation.mutate({
                  email: formData.get("email") as string,
                  role: formData.get("role") as string,
                });
              }}
            >
              <div className="space-y-5">
                <div>
                  <label className="block text-xs font-medium text-[#4A5568] uppercase tracking-wide mb-2">
                    Email Address *
                  </label>
                  <input
                    name="email"
                    type="email"
                    required
                    placeholder="colleague@company.com"
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#2A2A2A] text-white focus:outline-none focus:border-[#A68B5B] transition-colors placeholder-[#4A5568] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5568] uppercase tracking-wide mb-2">
                    Role *
                  </label>
                  <select
                    name="role"
                    required
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#2A2A2A] text-white focus:outline-none focus:border-[#A68B5B] transition-colors text-sm appearance-none"
                    style={{
                      backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%234A5568'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M19 9l-7 7-7-7'%3E%3C/path%3E%3C/svg%3E")`,
                      backgroundRepeat: "no-repeat",
                      backgroundPosition: "right 1rem center",
                      backgroundSize: "1.2rem",
                    }}
                  >
                    <option value="" className="bg-[#111111]">
                      Select role
                    </option>
                    {assignableRoles.map((role) => (
                      <option key={role} value={role} className="bg-[#111111]">
                        {roleLabels[role] || role}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex gap-4 mt-8">
                <button
                  type="button"
                  onClick={() => setShowInvite(false)}
                  className="flex-1 py-2.5 border border-[#2A2A2A] text-[#E1E1E1] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#1A1A1A] transition-colors duration-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="flex-1 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#8A7048] transition-colors duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {createMutation.isPending ? "Sending..." : "Send Invitation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
