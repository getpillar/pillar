import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Search,
  Building2,
  Phone,
  Mail,
  FileText,
  XCircle,
} from "lucide-react";
import { vendorApi } from "@/lib/api/procurement.api";
import { procurementKeys } from "@/lib/query-keys";
import { PageHeader, LoadingSpinner } from "@/components/ui";
import { CreateVendorInput } from "@pillar/shared";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";

const Card = ({
  children,
  className,
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={`bg-[#0A0A0A] border border-[#1A1A1A] ${className || ""}`}>
    {children}
  </div>
);
const CardContent = ({
  children,
  className,
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={`p-6 ${className || ""}`}>{children}</div>
);

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "outline" | "default";
  size?: "sm" | "md" | "lg";
}
const Button = ({ children, className, variant, ...props }: ButtonProps) => (
  <button
    className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${variant === "outline" ? "border border-[#1A1A1A] text-white hover:bg-[#1A1A1A]" : "bg-[#A68B5B] text-black hover:bg-[#8A7048]"} ${className || ""}`}
    {...props}
  >
    {children}
  </button>
);

const Input = ({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input
    className={`w-full px-4 py-2 bg-transparent border border-[#1A1A1A] text-white text-sm placeholder:text-[#4A5568] focus:outline-none focus:border-[#A68B5B]/50 ${className || ""}`}
    {...props}
  />
);

// Basic Modal component (assuming standard UI structure)
const Modal = ({
  isOpen,
  onClose,
  title,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="bg-[#111111] rounded border border-[#1A1A1A] shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex justify-between items-center p-4 border-b border-[#1A1A1A]">
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <button
            onClick={onClose}
            className="text-[#718096] hover:text-white transition-colors"
          >
            <XCircle className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export function VendorsPage() {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const { data: vendors = [], isLoading } = useQuery({
    queryKey: procurementKeys.vendors(),
    queryFn: () => vendorApi.getVendors(),
  });

  const createMutation = useMutation({
    mutationFn: vendorApi.createVendor,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: procurementKeys.vendors() });
      setIsCreateModalOpen(false);
      toast.success("Vendor created successfully");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Failed to create vendor"));
    },
  });

  const filteredVendors = vendors.filter(
    (v) =>
      v.companyName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.category?.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const data: CreateVendorInput = {
      companyName: formData.get("companyName") as string,
      contactName: (formData.get("contactName") as string) || undefined,
      email: (formData.get("email") as string) || undefined,
      phone: (formData.get("phone") as string) || undefined,
      category: (formData.get("category") as string) || undefined,
      paymentTerms: (formData.get("paymentTerms") as string) || "net_30",
      isActive: true,
    };
    createMutation.mutate(data);
  };

  if (isLoading) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vendors"
        description="Manage your suppliers, vendors, and procurement contacts."
        actions={
          <Button onClick={() => setIsCreateModalOpen(true)} className="gap-2">
            <Plus className="h-4 w-4" />
            Add Vendor
          </Button>
        }
      />

      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            placeholder="Search vendors..."
            value={searchTerm}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setSearchTerm(e.target.value)
            }
            className="pl-9"
          />
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {filteredVendors.map((vendor) => (
          <Card
            key={vendor.id}
            className="hover:border-[#A68B5B]/30 transition-colors"
          >
            <CardContent className="p-6">
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-950/40 text-blue-400 rounded">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-white line-clamp-1">
                      {vendor.companyName}
                    </h3>
                    <p className="text-sm text-[#718096]">
                      {vendor.category || "General Supplier"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                {vendor.contactName && (
                  <div className="flex items-center gap-2 text-sm text-[#E1E1E1]">
                    <span className="font-medium">{vendor.contactName}</span>
                  </div>
                )}
                {vendor.email && (
                  <div className="flex items-center gap-2 text-sm text-[#718096]">
                    <Mail className="w-4 h-4 text-[#4A5568]" />
                    <a
                      href={`mailto:${vendor.email}`}
                      className="hover:text-[#A68B5B] transition-colors"
                    >
                      {vendor.email}
                    </a>
                  </div>
                )}
                {vendor.phone && (
                  <div className="flex items-center gap-2 text-sm text-[#718096]">
                    <Phone className="w-4 h-4 text-[#4A5568]" />
                    <a
                      href={`tel:${vendor.phone}`}
                      className="hover:text-[#A68B5B] transition-colors"
                    >
                      {vendor.phone}
                    </a>
                  </div>
                )}
                <div className="flex items-center gap-2 text-sm text-[#718096]">
                  <FileText className="w-4 h-4 text-[#4A5568]" />
                  <span>
                    Terms: {vendor.paymentTerms.replace("_", " ").toUpperCase()}
                  </span>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t flex justify-end gap-2">
                <Button variant="outline" size="sm">
                  Edit
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
        {filteredVendors.length === 0 && (
          <div className="col-span-full py-12 text-center text-[#718096] bg-[#111111] border border-dashed border-[#1A1A1A] rounded">
            No vendors found matching your search.
          </div>
        )}
      </div>

      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Add New Vendor"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
              Company Name *
            </label>
            <Input
              name="companyName"
              required
              placeholder="Acme Building Supplies"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
              Contact Name
            </label>
            <Input name="contactName" placeholder="John Doe" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                Email
              </label>
              <Input type="email" name="email" placeholder="john@acme.com" />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                Phone
              </label>
              <Input name="phone" placeholder="(555) 123-4567" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                Category
              </label>
              <Input name="category" placeholder="Lumber, Concrete, etc." />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#E1E1E1] mb-1">
                Payment Terms
              </label>
              <select
                name="paymentTerms"
                className="w-full h-10 px-3 rounded-md border border-[#1A1A1A] bg-[#0A0A0A] text-white outline-none focus:border-[#A68B5B] transition-all"
              >
                <option value="cod">COD</option>
                <option value="net_15">Net 15</option>
                <option value="net_30" selected>
                  Net 30
                </option>
                <option value="net_60">Net 60</option>
              </select>
            </div>
          </div>
          <div className="pt-4 flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCreateModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? "Saving..." : "Save Vendor"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
