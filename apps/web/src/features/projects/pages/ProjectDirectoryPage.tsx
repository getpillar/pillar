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
      <div className="p-6 text-center text-red-600">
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
          <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Users className="h-6 w-6 text-blue-600" />
            Project Directory
          </h2>
          <p className="text-sm text-gray-500">
            Unified contact list for {contacts.length} project members and
            partners.
          </p>
        </div>
        <button
          onClick={() => setIsAddModalOpen(true)}
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
        >
          <Plus className="h-4 w-4" />
          Add Contact
        </button>
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
          <input
            type="text"
            placeholder="Search name, company, or role..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-blue-600 focus:border-transparent outline-none"
          />
        </div>
        <div className="flex gap-2">
          {(
            ["all", "team_member", "subcontractor", "project_contact"] as const
          ).map((type) => (
            <button
              key={type}
              onClick={() => setFilter(type)}
              className={`px-4 py-2 rounded-lg text-sm font-medium capitalize ${
                filter === type
                  ? "bg-blue-100 text-blue-700 border border-blue-200"
                  : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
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
          <div className="col-span-full py-12 text-center text-gray-500 bg-white rounded-xl border border-gray-200">
            No contacts found matching your search.
          </div>
        ) : (
          filteredContacts.map((contact) => (
            <div
              key={contact.id + contact.type}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden hover:shadow-md transition-shadow group"
            >
              <div className="p-5 border-b border-gray-100 relative">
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
                    className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 p-1 text-red-500 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}

                <div className="flex items-center gap-3 mb-3">
                  <div
                    className={`h-10 w-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                      contact.type === "team_member"
                        ? "bg-blue-100 text-blue-700"
                        : contact.type === "subcontractor"
                          ? "bg-purple-100 text-purple-700"
                          : "bg-orange-100 text-orange-700"
                    }`}
                  >
                    <span className="font-bold text-sm">
                      {contact.name.substring(0, 2).toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <h3
                      className="font-semibold text-gray-900 truncate pr-6"
                      title={contact.name}
                    >
                      {contact.name}
                    </h3>
                    <div className="flex items-center text-xs text-gray-500 gap-1">
                      <Briefcase className="h-3 w-3" />
                      <span className="truncate max-w-[150px]">
                        {contact.role}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="inline-flex px-2 py-1 rounded-full text-xs font-medium capitalize bg-gray-100 text-gray-600 mb-2">
                  {contact.company || contact.type.replace("_", " ")}
                </div>
              </div>

              <div className="p-4 space-y-3 bg-gray-50">
                {contact.email ? (
                  <a
                    href={`mailto:${contact.email}`}
                    className="flex items-center gap-3 text-sm text-gray-600 hover:text-blue-600"
                  >
                    <Mail className="h-4 w-4 flex-shrink-0" />
                    <span className="truncate">{contact.email}</span>
                  </a>
                ) : (
                  <div className="flex items-center gap-3 text-sm text-gray-400">
                    <Mail className="h-4 w-4 flex-shrink-0" />
                    <span>No email</span>
                  </div>
                )}

                {contact.phone ? (
                  <a
                    href={`tel:${contact.phone}`}
                    className="flex items-center gap-3 text-sm text-gray-600 hover:text-blue-600"
                  >
                    <Phone className="h-4 w-4 flex-shrink-0" />
                    <span>{contact.phone}</span>
                  </a>
                ) : (
                  <div className="flex items-center gap-3 text-sm text-gray-400">
                    <Phone className="h-4 w-4 flex-shrink-0" />
                    <span>No phone</span>
                  </div>
                )}

                {contact.address && (
                  <div className="flex items-start gap-3 text-sm text-gray-600">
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-gray-900">
            Add External Contact
          </h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600"
          >
            ×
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
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Name *
            </label>
            <input
              required
              type="text"
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={formData.name}
              onChange={(e) =>
                setFormData({ ...formData, name: e.target.value })
              }
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Company
              </label>
              <input
                type="text"
                className="w-full rounded-lg border border-gray-300 px-3 py-2"
                value={formData.company}
                onChange={(e) =>
                  setFormData({ ...formData, company: e.target.value })
                }
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Role *
              </label>
              <input
                required
                type="text"
                placeholder="e.g. Architect"
                className="w-full rounded-lg border border-gray-300 px-3 py-2"
                value={formData.role}
                onChange={(e) =>
                  setFormData({ ...formData, role: e.target.value })
                }
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Email
            </label>
            <input
              type="email"
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
              value={formData.email}
              onChange={(e) =>
                setFormData({ ...formData, email: e.target.value })
              }
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Phone
            </label>
            <input
              type="tel"
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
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
              className="rounded text-blue-600"
            />
            <label htmlFor="isPrimary" className="text-sm text-gray-700">
              Set as Primary Contact
            </label>
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t mt-6">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
            >
              {mutation.isPending ? "Saving..." : "Save Contact"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
