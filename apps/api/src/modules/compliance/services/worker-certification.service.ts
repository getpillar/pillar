import { prisma } from "@pillar/database";
import type {
  CreateWorkerCertificationInput,
  UpdateWorkerCertificationInput,
} from "@pillar/shared";

export function enrichCert(cert: Record<string, unknown>) {
  const now = new Date();
  const expiresAt = cert.expiresAt as Date | null | undefined;
  let daysToExpiry = null;
  if (expiresAt) {
    daysToExpiry = Math.ceil(
      (expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
    );
  }

  return {
    ...cert,
    daysToExpiry,
  };
}

export const getWorkerCertifications = async (
  workerId: string,
  tenantId: string,
) => {
  const certs = await prisma.workerCertification.findMany({
    where: { workerId, tenantId, deletedAt: null },
    orderBy: { expiresAt: "asc" },
    take: 50,
  });

  return { data: certs.map(enrichCert) };
};

export const getCertificationById = async (id: string, tenantId: string) => {
  const cert = await prisma.workerCertification.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      worker: {
        select: { id: true, name: true, role: true, trade: true },
      },
    },
  });

  if (!cert) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: enrichCert(cert) };
};

export const getExpiringCertifications = async (tenantId: string) => {
  const now = new Date();
  const ninetyDaysFromNow = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

  const certs = await prisma.workerCertification.findMany({
    where: {
      tenantId,
      status: { in: ["valid", "expiring_soon", "pending_renewal"] },
      expiresAt: { lte: ninetyDaysFromNow },
      deletedAt: null,
    },
    include: {
      worker: {
        select: { id: true, name: true, role: true, trade: true },
      },
    },
    orderBy: { expiresAt: "asc" },
    take: 50,
  });

  return { data: certs.map(enrichCert) };
};

export const createCertification = async (
  params: CreateWorkerCertificationInput & {
    tenantId: string;
    userId?: string;
  },
) => {
  const { tenantId, userId, ...body } = params;

  const worker = await prisma.worker.findFirst({
    where: { id: params.workerId, tenantId, deletedAt: null },
  });

  if (!worker) {
    return { error: "WORKER_NOT_FOUND" as const };
  }

  let status = "valid";
  if (params.expiresAt) {
    const expiresAt = new Date(params.expiresAt);
    const now = new Date();
    const daysToExpiry = Math.ceil(
      (expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
    );
    const reminderDays = Number(params.reminderDays || 30);

    if (daysToExpiry <= 0) status = "expired";
    else if (daysToExpiry <= reminderDays) status = "expiring_soon";
  }

  const cert = await prisma.workerCertification.create({
    data: {
      ...body,
      tenantId,
      workerId: params.workerId,
      certName: params.certName,
      category: params.category,
      issuedAt: new Date(params.issuedAt),
      expiresAt: params.expiresAt ? new Date(params.expiresAt) : null,
      status,
      verifiedBy: userId,
      verifiedAt: new Date(),
    },
  });

  return { data: cert };
};

export const updateCertification = async (
  id: string,
  tenantId: string,
  body: UpdateWorkerCertificationInput,
) => {
  const updateData: Record<string, unknown> = { ...body };
  if (body.issuedAt) updateData.issuedAt = new Date(body.issuedAt);
  if (body.expiresAt) updateData.expiresAt = new Date(body.expiresAt);

  const result = await prisma.workerCertification.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  const updated = await prisma.workerCertification.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!updated) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: enrichCert(updated) };
};

export const deleteCertification = async (id: string, tenantId: string) => {
  const result = await prisma.workerCertification.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: true };
};
