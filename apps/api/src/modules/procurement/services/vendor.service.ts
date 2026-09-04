import { prisma } from "@pillar/database";

export const getVendors = async (tenantId: string) => {
  const vendors = await prisma.vendor.findMany({
    where: {
      tenantId,
      isActive: true,
      deletedAt: null,
    },
    orderBy: { companyName: "asc" },
    take: 50,
  });

  return { data: vendors };
};

export const getVendorById = async (id: string, tenantId: string) => {
  const vendor = await prisma.vendor.findFirst({
    where: {
      id,
      tenantId,
      deletedAt: null,
    },
  });

  if (!vendor) {
    return { error: "NOT_FOUND" };
  }

  return { data: vendor };
};

export const createVendor = async (params: {
  tenantId: string;
  companyName: string;
  email?: string;
  [key: string]: unknown;
}) => {
  const { tenantId, email, ...data } = params;

  if (email) {
    const existing = await prisma.vendor.findUnique({
      where: {
        tenantId_email: {
          tenantId,
          email,
        },
      },
    });

    if (existing) {
      return { error: "BAD_REQUEST" };
    }
  }

  const vendor = await prisma.vendor.create({
    data: {
      ...data,
      email,
      tenantId,
    },
  });

  return { data: vendor };
};

export const updateVendor = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const vendor = await prisma.vendor.findFirst({
    where: {
      id,
      tenantId,
      deletedAt: null,
    },
  });

  if (!vendor) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.vendor.update({
    where: { id },
    data,
  });

  return { data: updated };
};

export const deleteVendor = async (id: string, tenantId: string) => {
  const result = await prisma.vendor.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { isActive: false, deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
