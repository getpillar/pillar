import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Users,
  Mail,
  Phone,
  MapPin,
  Search,
  Plus,
  Briefcase,
  Star,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { useState } from "react";

interface Contact {
  id: string;
  type: "project_contact" | "subcontractor" | "team_member";
  name: string;
  company: string | null;
  role: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  isPrimary: boolean;
  notes: string | null;
}

export function ProjectDirectoryPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<
    "all" | "project_contact" | "subcontractor" | "team_member"
  >("all");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["directory", projectId],
    queryFn: () => api.get(`/directory/projects/${projectId}`),
    enabled: !!projectId,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/directory/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["directory", projectId] });
    },
  });

  const contacts: Contact[] = data?.data?.data || [];

  const filteredContacts = contacts.filter((c) => {
    const matchesSearch =
      (c.name?.toLowerCase() || "").includes(search.toLowerCase()) ||
      (c.company?.toLowerCase() || "").includes(search.toLowerCase()) ||
      (c.role?.toLowerCase() || "").includes(search.toLowerCase());
    const matchesFilter = filter === "all" || c.type === filter;
    return matchesSearch && matchesFilter;
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-6 text-center text-red-400">
        Failed to load directory.{" "}
        {error instanceof Error ? error.message : "Unknown error"}
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Users className="h-6 w-6 text-[#A68B5B]" />
            Project Directory
          </h2>
          <p className="text-sm text-[#718096]">
            Unified contact list for {contacts.length} project members and
            partners.
          </p>
        </div>
        <button
          onClick={() => setIsAddModalOpen(true)}
          className="flex items-center gap-2 rounded-lg bg-[#A68B5B] px-4 py-2 text-sm font-medium text-white hover:bg-[#A68B5B]/90 transition-colors"
        >
          <Plus className="h-4 w-4" />
          Add Contact
        </button>
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-[#4A5568]" />
          <input
            type="text"
            placeholder="Search name, company, or role..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 rounded border border-[#1A1A1A] bg-[#111111] text-white focus:border-[#A68B5B] outline-none transition-all placeholder-[#4A5568]"
          />
        </div>
        <div className="flex gap-2">
          {(
            ["all", "team_member", "subcontractor", "project_contact"] as const
          ).map((type) => (
            <button
              key={type}
              onClick={() => setFilter(type)}
              className={`px-4 py-2 rounded text-sm font-medium capitalize border transition-all ${
                filter === type
                  ? "bg-[#A68B5B]/10 text-[#A68B5B] border-[#A68B5B]/30"
                  : "bg-[#111111] text-[#718096] border-[#1A1A1A] hover:bg-[#111111]/[0.01] hover:text-white"
              }`}
            >
              {type === "project_contact" ? "External" : type.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      {/* Contacts Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {filteredContacts.length === 0 ? (
          <div className="col-span-full py-12 text-center text-[#718096] bg-[#111111] rounded border border-[#1A1A1A]">
            No contacts found matching your search.
          </div>
        ) : (
          filteredContacts.map((contact) => (
            <div
              key={contact.id + contact.type}
              className="bg-[#111111] rounded border border-[#1A1A1A] overflow-hidden hover:border-[#2A2A2A] transition-all duration-300 group"
            >
              <div className="p-5 border-b border-[#1A1A1A] relative">
                {contact.isPrimary && (
                  <Star className="absolute top-4 right-4 h-4 w-4 text-amber-400 fill-amber-400" />
                )}
                {contact.type === "project_contact" && (
                  <button
                    onClick={() => {
                      if (window.confirm("Delete this contact?")) {
                        deleteMutation.mutate(contact.id);
                      }
                    }}
                    className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 p-1 text-red-400 hover:bg-red-950/20 rounded transition-all"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}

                <div className="flex items-center gap-3 mb-3">
                  <div
                    className={`h-10 w-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                      contact.type === "team_member"
                        ? "bg-blue-950/40 text-blue-400"
                        : contact.type === "subcontractor"
                          ? "bg-purple-950/40 text-purple-400"
                          : "bg-orange-950/40 text-orange-400"
                    }`}
                  >
                    <span className="font-bold text-sm">
                      {contact.name.substring(0, 2).toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <h3
                      className="font-semibold text-white truncate pr-6"
                      title={contact.name}
                    >
                      {contact.name}
                    </h3>
                    <div className="flex items-center text-xs text-[#718096] gap-1">
                      <Briefcase className="h-3 w-3" />
                      <span className="truncate max-w-[150px]">
                        {contact.role}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="inline-flex px-2 py-1 rounded text-xs font-medium capitalize bg-[#1A1A1A] text-[#E1E1E1] border border-[#2A2A2A]/40 mb-2">
                  {contact.company || contact.type.replace("_", " ")}
                </div>
              </div>

              <div className="p-4 space-y-3 bg-[#0A0A0A]">
                {contact.email ? (
                  <a
                    href={`mailto:${contact.email}`}
                    className="flex items-center gap-3 text-sm text-[#718096] hover:text-[#A68B5B] transition-colors"
                  >
                    <Mail className="h-4 w-4 flex-shrink-0" />
                    <span className="truncate">{contact.email}</span>
                  </a>
                ) : (
                  <div className="flex items-center gap-3 text-sm text-[#4A5568]">
                    <Mail className="h-4 w-4 flex-shrink-0" />
                    <span>No email</span>
                  </div>
                )}

                {contact.phone ? (
                  <a
                    href={`tel:${contact.phone}`}
                    className="flex items-center gap-3 text-sm text-[#718096] hover:text-[#A68B5B] transition-colors"
                  >
                    <Phone className="h-4 w-4 flex-shrink-0" />
                    <span>{contact.phone}</span>
                  </a>
                ) : (
                  <div className="flex items-center gap-3 text-sm text-[#4A5568]">
                    <Phone className="h-4 w-4 flex-shrink-0" />
                    <span>No phone</span>
                  </div>
                )}

                {contact.address && (
                  <div className="flex items-start gap-3 text-sm text-[#718096]">
                    <MapPin className="h-4 w-4 flex-shrink-0 mt-0.5" />
                    <span className="line-clamp-2">{contact.address}</span>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {isAddModalOpen && (
        <AddContactModal
          projectId={projectId!}
          onClose={() => setIsAddModalOpen(false)}
          onSuccess={() => {
            setIsAddModalOpen(false);
            queryClient.invalidateQueries({
              queryKey: ["directory", projectId],
            });
          }}
        />
      )}
    </div>
  );
}

function AddContactModal({
  projectId,
  onClose,
  onSuccess,
}: {
  projectId: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [formData, setFormData] = useState({
    name: "",
    company: "",
    role: "",
    email: "",
    phone: "",
    address: "",
    isPrimary: false,
    notes: "",
  });

  const mutation = useMutation({
    mutationFn: (data: Partial<Contact>) =>
      api.post(`/directory`, { ...data, projectId }),
    onSuccess,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-[#111111] rounded border border-[#1A1A1A] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1A1A1A] flex items-center justify-between bg-[#0A0A0A]">
          <h3 className="text-lg font-semibold text-white">
            Add External Contact
          </h3>
          <button
            onClick={onClose}
            className="text-[#4A5568] hover:text-white transition-colors text-xl font-bold"
          >
            &times;
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate(formData);
          }}
          className="p-6 space-y-4"
        >
          <div>
            <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
              Name *
            </label>
            <input
              required
              type="text"
              className="w-full rounded border border-[#1A1A1A] bg-[#0A0A0A] text-white px-3 py-2 outline-none focus:border-[#A68B5B] transition-all"
              value={formData.name}
              onChange={(e) =>
                setFormData({ ...formData, name: e.target.value })
              }
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                Company
              </label>
              <input
                type="text"
                className="w-full rounded border border-[#1A1A1A] bg-[#0A0A0A] text-white px-3 py-2 outline-none focus:border-[#A68B5B] transition-all"
                value={formData.company}
                onChange={(e) =>
                  setFormData({ ...formData, company: e.target.value })
                }
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                Role *
              </label>
              <input
                required
                type="text"
                placeholder="e.g. Architect"
                className="w-full rounded border border-[#1A1A1A] bg-[#0A0A0A] text-white px-3 py-2 outline-none focus:border-[#A68B5B] transition-all placeholder-[#4A5568]"
                value={formData.role}
                onChange={(e) =>
                  setFormData({ ...formData, role: e.target.value })
                }
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
              Email
            </label>
            <input
              type="email"
              className="w-full rounded border border-[#1A1A1A] bg-[#0A0A0A] text-white px-3 py-2 outline-none focus:border-[#A68B5B] transition-all"
              value={formData.email}
              onChange={(e) =>
                setFormData({ ...formData, email: e.target.value })
              }
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
              Phone
            </label>
            <input
              type="tel"
              className="w-full rounded border border-[#1A1A1A] bg-[#0A0A0A] text-white px-3 py-2 outline-none focus:border-[#A68B5B] transition-all"
              value={formData.phone}
              onChange={(e) =>
                setFormData({ ...formData, phone: e.target.value })
              }
            />
          </div>

          <div className="flex items-center gap-2 mt-4">
            <input
              type="checkbox"
              id="isPrimary"
              checked={formData.isPrimary}
              onChange={(e) =>
                setFormData({ ...formData, isPrimary: e.target.checked })
              }
              className="rounded text-[#A68B5B] bg-[#0A0A0A] border-[#1A1A1A] focus:ring-0 focus:ring-offset-0"
            />
            <label htmlFor="isPrimary" className="text-sm text-[#718096] select-none cursor-pointer hover:text-white transition-colors">
              Set as Primary Contact
            </label>
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-[#1A1A1A] mt-6">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#718096] hover:text-white hover:bg-[#111111]/[0.02] rounded transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="px-4 py-2 text-sm font-medium text-[#0A0A0A] bg-[#A68B5B] hover:bg-[#A68B5B]/90 transition-all rounded disabled:opacity-50"
            >
              {mutation.isPending ? "Saving..." : "Save Contact"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
