import { prisma } from "@pillar/database";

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
    where: { workerId, tenantId },
    orderBy: { expiresAt: "asc" },
    take: 50,
  });

  return { data: certs.map(enrichCert) };
};

export const getCertificationById = async (id: string, tenantId: string) => {
  const cert = await prisma.workerCertification.findFirst({
    where: { id, tenantId },
    include: {
      worker: {
        select: { id: true, name: true, role: true, trade: true },
      },
    },
  });

  if (!cert) {
    return { error: "NOT_FOUND" };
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

export const createCertification = async (params: {
  tenantId: string;
  userId?: string;
  workerId: string;
  certName: string;
  category: string;
  issuedAt: string;
  expiresAt?: string;
  reminderDays?: number;
  [key: string]: unknown;
}) => {
  const { tenantId, userId, ...body } = params;

  const worker = await prisma.worker.findFirst({
    where: { id: params.workerId, tenantId },
  });

  if (!worker) {
    return { error: "WORKER_NOT_FOUND" };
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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any,
) => {
  const updateData: Record<string, unknown> = { ...body };
  if (body.issuedAt) updateData.issuedAt = new Date(body.issuedAt);
  if (body.expiresAt) updateData.expiresAt = new Date(body.expiresAt);

  const result = await prisma.workerCertification.updateMany({
    where: { id, tenantId },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.workerCertification.findFirst({
    where: { id },
  });

  return { data: enrichCert(updated!) };
};

export const deleteCertification = async (id: string, tenantId: string) => {
  const result = await prisma.workerCertification.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
