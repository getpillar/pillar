import { prisma } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import type {
  CreateInsuranceCertificateInput,
  UpdateInsuranceCertificateInput,
} from "@pillar/shared";
import type { ListInsuranceCertificatesQuery } from "@/modules/compliance/schemas/insurance-certificate.schema.js";
import {
  resolveRestrictedProjectIds,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";

export function enrichCertificate(cert: Record<string, unknown>) {
  const now = new Date();
  const expirationDate = cert.expirationDate as Date;
  const reminderDays = (cert.reminderDays as number) || 30;

  const daysToExpiry = expirationDate
    ? Math.ceil(
        (expirationDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      )
    : null;

  return {
    ...cert,
    daysToExpiry,
    isExpired: expirationDate && expirationDate < now,
    isExpiringSoon:
      daysToExpiry !== null && daysToExpiry <= reminderDays && daysToExpiry > 0,
  };
}

export const getInsuranceCertificates = async (
  tenantId: string,
  query: Partial<ListInsuranceCertificatesQuery> = {},
  accessScope?: ProjectAccessScope,
) => {
  const { status, certificateType, search } = query;
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
  const skip = (page - 1) * limit;

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );
  const scopeFilter: Prisma.InsuranceCertificateWhereInput =
    allowedProjectIds !== undefined
      ? { OR: [{ projectId: { in: allowedProjectIds } }, { projectId: null }] }
      : {};

  const where: Prisma.InsuranceCertificateWhereInput = {
    tenantId,
    deletedAt: null,
    ...scopeFilter,
    ...(status && { status }),
    ...(certificateType && { certificateType }),
    ...(search && {
      OR: [
        { insurer: { contains: search, mode: "insensitive" } },
        { policyNumber: { contains: search, mode: "insensitive" } },
        { holderName: { contains: search, mode: "insensitive" } },
      ],
    }),
  };

  const [certificates, total] = await Promise.all([
    prisma.insuranceCertificate.findMany({
      where,
      include: {
        subcontractor: { select: { id: true, companyName: true } },
        project: { select: { id: true, name: true } },
      },
      orderBy: { expirationDate: "asc" },
      skip,
      take: limit,
    }),
    prisma.insuranceCertificate.count({ where }),
  ]);

  return {
    data: certificates.map(enrichCertificate),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getInsuranceCertificateById = async (
  id: string,
  tenantId: string,
) => {
  const certificate = await prisma.insuranceCertificate.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      subcontractor: { select: { id: true, companyName: true } },
      project: { select: { id: true, name: true } },
    },
  });

  if (!certificate) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: enrichCertificate(certificate) };
};

export const getProjectInsuranceCertificates = async (
  projectId: string,
  tenantId: string,
  query: { page?: number | string; limit?: number | string } = {},
) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
  const skip = (page - 1) * limit;

  const where: Prisma.InsuranceCertificateWhereInput = {
    projectId,
    tenantId,
    deletedAt: null,
  };

  const [certificates, total] = await Promise.all([
    prisma.insuranceCertificate.findMany({
      where,
      include: {
        subcontractor: { select: { id: true, companyName: true } },
      },
      orderBy: { expirationDate: "asc" },
      skip,
      take: limit,
    }),
    prisma.insuranceCertificate.count({ where }),
  ]);

  return {
    data: certificates.map(enrichCertificate),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getSubcontractorInsuranceCertificates = async (
  subcontractorId: string,
  tenantId: string,
  query: { page?: number | string; limit?: number | string } = {},
) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
  const skip = (page - 1) * limit;

  const where: Prisma.InsuranceCertificateWhereInput = {
    subcontractorId,
    tenantId,
    deletedAt: null,
  };

  const [certificates, total] = await Promise.all([
    prisma.insuranceCertificate.findMany({
      where,
      include: {
        project: { select: { id: true, name: true } },
      },
      orderBy: { expirationDate: "asc" },
      skip,
      take: limit,
    }),
    prisma.insuranceCertificate.count({ where }),
  ]);

  return {
    data: certificates.map(enrichCertificate),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getExpiringInsuranceCertificates = async (
  tenantId: string,
  query: { page?: number | string; limit?: number | string } = {},
  accessScope?: ProjectAccessScope,
) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
  const skip = (page - 1) * limit;

  const now = new Date();
  const ninetyDaysFromNow = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );

  const where: Prisma.InsuranceCertificateWhereInput = {
    tenantId,
    status: { in: ["active", "expiring_soon"] },
    expirationDate: { lte: ninetyDaysFromNow },
    deletedAt: null,
    ...(allowedProjectIds !== undefined && {
      OR: [{ projectId: { in: allowedProjectIds } }, { projectId: null }],
    }),
  };

  const [expiring, total] = await Promise.all([
    prisma.insuranceCertificate.findMany({
      where,
      include: {
        subcontractor: { select: { id: true, companyName: true } },
        project: { select: { id: true, name: true } },
      },
      orderBy: { expirationDate: "asc" },
      skip,
      take: limit,
    }),
    prisma.insuranceCertificate.count({ where }),
  ]);

  return {
    data: expiring.map(enrichCertificate),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const createInsuranceCertificate = async (
  params: CreateInsuranceCertificateInput & {
    tenantId: string;
    userId?: string;
  },
) => {
  const { tenantId, userId, ...body } = params;

  const subcontractor = await prisma.subcontractor.findFirst({
    where: { id: String(body.subcontractorId), tenantId },
  });
  if (!subcontractor) {
    return { error: "NOT_FOUND" as const, message: "Subcontractor not found" };
  }

  if (body.projectId) {
    const project = await prisma.project.findFirst({
      where: { id: body.projectId, tenantId, deletedAt: null },
    });
    if (!project) {
      return { error: "NOT_FOUND" as const, message: "Project not found" };
    }
  }

  const expirationDate = new Date(body.expirationDate as string);
  const now = new Date();
  const daysToExpiry = Math.ceil(
    (expirationDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
  );
  const reminderDays = Number(body.reminderDays || 30);

  let status = "active";
  if (daysToExpiry <= 0) status = "expired";
  else if (daysToExpiry <= reminderDays) status = "expiring_soon";

  const certificate = await prisma.insuranceCertificate.create({
    data: {
      ...body,
      subcontractorId: String(body.subcontractorId),
      certificateType: String(body.certificateType),
      policyNumber: String(body.policyNumber),
      insurer: String(body.insurer),
      tenantId,
      createdBy: userId,
      effectiveDate: new Date(body.effectiveDate as string),
      expirationDate,
      status,
    },
  });

  return { data: certificate };
};

export const updateInsuranceCertificate = async (
  id: string,
  tenantId: string,
  body: UpdateInsuranceCertificateInput,
) => {
  const updateData: Record<string, unknown> = { ...body };

  if (body.effectiveDate)
    updateData.effectiveDate = new Date(body.effectiveDate as string);
  if (body.expirationDate)
    updateData.expirationDate = new Date(body.expirationDate as string);

  const result = await prisma.insuranceCertificate.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  const updated = await prisma.insuranceCertificate.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      subcontractor: { select: { id: true, companyName: true } },
      project: { select: { id: true, name: true } },
    },
  });

  if (!updated) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: enrichCertificate(updated) };
};

export const deleteInsuranceCertificate = async (
  id: string,
  tenantId: string,
) => {
  const result = await prisma.insuranceCertificate.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: true };
};

export const requestInsuranceCertificateRenewal = async (
  id: string,
  tenantId: string,
) => {
  const result = await prisma.insuranceCertificate.updateMany({
    where: {
      id,
      tenantId,
      status: { in: ["active", "expiring_soon", "expired"] },
      deletedAt: null,
    },
    data: { renewalRequestedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" as const };
  }

  const updated = await prisma.insuranceCertificate.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      subcontractor: { select: { id: true, companyName: true } },
    },
  });

  if (!updated) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: enrichCertificate(updated) };
};
