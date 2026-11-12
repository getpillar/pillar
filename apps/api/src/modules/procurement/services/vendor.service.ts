import { prisma } from "@pillar/database";
import type { CreateVendorInput, UpdateVendorInput } from "@pillar/shared";
import {
  buildPaginationMeta,
  isPrismaUniqueViolation,
  normalizePagination,
} from "@/modules/procurement/services/procurement.util.js";

const TERMINAL_PO_STATUSES = ["closed", "void"];

function normalizeOptionalEmail(email?: string | null): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Lists vendors for a tenant with filtering and bounded pagination.
 */
export const getVendors = async (
  tenantId: string,
  query?: {
    page?: number;
    limit?: number;
    search?: string;
    category?: string;
    isActive?: boolean;
    includeInactive?: boolean;
  },
) => {
  const { page, limit, skip } = normalizePagination(query);

  const where: Record<string, unknown> = {
    tenantId,
    deletedAt: null,
  };

  if (query?.isActive !== undefined) {
    where.isActive = query.isActive;
  } else if (!query?.includeInactive) {
    where.isActive = true;
  }

  if (query?.category?.trim()) {
    where.category = query.category.trim();
  }

  if (query?.search?.trim()) {
    const trimmed = query.search.trim();
    where.OR = [
      { companyName: { contains: trimmed, mode: "insensitive" } },
      { contactName: { contains: trimmed, mode: "insensitive" } },
      { email: { contains: trimmed, mode: "insensitive" } },
    ];
  }

  const [vendors, totalRaw] = await Promise.all([
    prisma.vendor.findMany({
      where,
      orderBy: { companyName: "asc" },
      skip,
      take: limit,
    }),
    prisma.vendor.count({ where }),
  ]);

  return {
    data: vendors,
    pagination: buildPaginationMeta(totalRaw, page, limit, vendors.length),
  };
};

/**
 * Fetches an active vendor by ID within the tenant.
 */
export const getVendorById = async (id: string, tenantId: string) => {
  const vendor = await prisma.vendor.findFirst({
    where: {
      id,
      tenantId,
      deletedAt: null,
    },
  });

  if (!vendor) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: vendor };
};

/**
 * Creates a vendor with whitelisted fields and per-tenant duplicate email enforcement.
 */
export const createVendor = async (
  params: CreateVendorInput & {
    tenantId: string;
  },
) => {
  const { tenantId } = params;
  const normalizedEmail = normalizeOptionalEmail(params.email);

  if (normalizedEmail) {
    const existing = await prisma.vendor.findFirst({
      where: {
        tenantId,
        deletedAt: null,
        email: { equals: normalizedEmail, mode: "insensitive" },
      },
      select: { id: true },
    });

    if (existing) {
      return {
        error: "CONFLICT" as const,
        message: "Vendor with this email already exists",
      };
    }
  }

  try {
    const vendor = await prisma.vendor.create({
      data: {
        tenantId,
        companyName: params.companyName.trim(),
        contactName: params.contactName ?? null,
        email: normalizedEmail,
        phone: params.phone ?? null,
        address: params.address ?? null,
        category: params.category ?? null,
        taxId: params.taxId ?? null,
        paymentTerms: params.paymentTerms ?? "net_30",
        notes: params.notes ?? null,
        isActive: params.isActive ?? true,
      },
    });

    return { data: vendor };
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      return {
        error: "CONFLICT" as const,
        message: "Vendor with this email already exists",
      };
    }
    throw err;
  }
};

/**
 * Updates an active vendor with whitelisted fields and tenant-scoped duplicate email checks.
 */
export const updateVendor = async (
  id: string,
  tenantId: string,
  data: UpdateVendorInput,
) => {
  const vendor = await prisma.vendor.findFirst({
    where: {
      id,
      tenantId,
      deletedAt: null,
    },
  });

  if (!vendor) {
    return { error: "NOT_FOUND" as const };
  }

  const updateFields: Record<string, unknown> = {};

  if (data.companyName !== undefined) {
    updateFields.companyName = data.companyName.trim();
  }
  if (data.contactName !== undefined) {
    updateFields.contactName = data.contactName;
  }
  if (data.phone !== undefined) updateFields.phone = data.phone;
  if (data.address !== undefined) updateFields.address = data.address;
  if (data.category !== undefined) updateFields.category = data.category;
  if (data.taxId !== undefined) updateFields.taxId = data.taxId;
  if (data.paymentTerms !== undefined) {
    updateFields.paymentTerms = data.paymentTerms;
  }
  if (data.notes !== undefined) updateFields.notes = data.notes;
  if (data.isActive !== undefined) updateFields.isActive = data.isActive;

  if (data.email !== undefined) {
    const normalizedEmail = normalizeOptionalEmail(data.email);
    if (normalizedEmail) {
      const existing = await prisma.vendor.findFirst({
        where: {
          tenantId,
          deletedAt: null,
          id: { not: id },
          email: { equals: normalizedEmail, mode: "insensitive" },
        },
        select: { id: true },
      });

      if (existing) {
        return {
          error: "CONFLICT" as const,
          message: "Vendor with this email already exists",
        };
      }
    }
    updateFields.email = normalizedEmail;
  }

  try {
    const result = await prisma.vendor.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: updateFields,
    });

    if (result.count === 0) {
      return { error: "NOT_FOUND" as const };
    }

    const updated = await prisma.vendor.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!updated) {
      return { error: "NOT_FOUND" as const };
    }

    return { data: updated };
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      return {
        error: "CONFLICT" as const,
        message: "Vendor with this email already exists",
      };
    }
    throw err;
  }
};

/**
 * Soft-deletes a vendor only if it has no active/non-terminal purchase orders.
 */
export const deleteVendor = async (id: string, tenantId: string) => {
  const existing = await prisma.vendor.findFirst({
    where: { id, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  const activePoCount = await prisma.purchaseOrder.count({
    where: {
      tenantId,
      vendorId: id,
      deletedAt: null,
      status: { notIn: TERMINAL_PO_STATUSES },
    },
  });

  if (activePoCount > 0) {
    return {
      error: "CONFLICT" as const,
      message: "Cannot delete vendor with active purchase orders",
    };
  }

  const result = await prisma.vendor.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { isActive: false, deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: true };
};
