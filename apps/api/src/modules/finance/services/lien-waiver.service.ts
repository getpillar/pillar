import { prisma } from "@pillar/database";
import type {
  CreateLienWaiverInput,
  SignLienWaiverInput,
  ConvertLienWaiverInput,
  RejectLienWaiverInput,
} from "@pillar/shared";
import { reportsQueue } from "@/common/queues.js";
import { notifyUsers } from "@/common/integrations/notifications.js";
import { storageService } from "@/common/services/storage.service.js";

async function resolveWaiverDocumentUrl(
  documentUrl: string | null,
): Promise<string | null> {
  return storageService.resolveDocumentUrl(documentUrl);
}

export const getProjectLienWaivers = async (
  projectId: string,
  tenantId: string,
  query: {
    status?: string;
    type?: string;
    vendorId?: string;
    page?: number;
    limit?: number;
  } = {},
) => {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 50));
  const skip = (page - 1) * limit;

  const waivers = await prisma.lienWaiver.findMany({
    where: {
      tenantId,
      projectId,
      deletedAt: null,
      ...(query.status && { status: query.status }),
      ...(query.type && { type: query.type }),
      ...(query.vendorId && { vendorId: query.vendorId }),
    },
    orderBy: { createdAt: "desc" },
    include: {
      project: { select: { id: true, name: true } },
    },
    take: limit,
    skip,
  });

  const vendorIds = Array.from(
    new Set(waivers.map((w) => w.vendorId).filter(Boolean) as string[]),
  );
  const vendors =
    vendorIds.length > 0
      ? await prisma.vendor.findMany({
          where: { id: { in: vendorIds }, tenantId, deletedAt: null },
          select: { id: true, companyName: true, email: true },
        })
      : [];
  const vendorMap = new Map(vendors.map((v) => [v.id, v]));

  const data = await Promise.all(
    waivers.map(async (w) => ({
      ...w,
      documentUrl: await resolveWaiverDocumentUrl(w.documentUrl),
      amount: Number(w.amount),
      vendor:
        w.vendorId && vendorMap.has(w.vendorId)
          ? {
              id: w.vendorId,
              name: vendorMap.get(w.vendorId)!.companyName,
              email: vendorMap.get(w.vendorId)!.email,
            }
          : null,
    })),
  );

  return { data };
};

export const getLienWaiverById = async (id: string, tenantId: string) => {
  const waiver = await prisma.lienWaiver.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  if (!waiver) {
    return { error: "NOT_FOUND" as const };
  }

  let vendor = null;
  if (waiver.vendorId) {
    const v = await prisma.vendor.findFirst({
      where: { id: waiver.vendorId, tenantId, deletedAt: null },
      select: { id: true, companyName: true, email: true },
    });
    if (v) {
      vendor = { id: v.id, name: v.companyName, email: v.email };
    }
  }

  return {
    data: {
      ...waiver,
      documentUrl: await resolveWaiverDocumentUrl(waiver.documentUrl),
      amount: Number(waiver.amount),
      vendor,
    },
  };
};

export const createLienWaiver = async (
  params: CreateLienWaiverInput & {
    tenantId: string;
    userId?: string;
    projectId: string;
  },
) => {
  const { tenantId, projectId, vendorId, type, amount, status } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
  });
  if (!project) {
    return { error: "PROJECT_NOT_FOUND" as const };
  }

  if (vendorId) {
    const vendor = await prisma.vendor.findFirst({
      where: { id: vendorId, tenantId, deletedAt: null },
    });
    if (!vendor) {
      return { error: "VENDOR_NOT_FOUND" as const };
    }
  }

  const initialStatus = status || "DRAFT";

  const waiver = await prisma.lienWaiver.create({
    data: {
      tenantId,
      projectId,
      vendorId: vendorId || null,
      type,
      amount,
      status: initialStatus,
    },
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  // Offload PDF generation to background worker
  await reportsQueue.add("generate-lien-waiver", {
    tenantId,
    projectId,
    waiverId: waiver.id,
    type,
    amount,
  });

  return {
    data: {
      ...waiver,
      amount: Number(waiver.amount),
    },
  };
};

export const requestLienWaiverSignature = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const waiver = await prisma.lienWaiver.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: { project: { select: { id: true, name: true } } },
  });

  if (!waiver) {
    return { error: "NOT_FOUND" as const };
  }

  if (waiver.status === "SIGNED") {
    return { error: "ALREADY_SIGNED" as const };
  }

  const updated = await prisma.lienWaiver.update({
    where: { id, tenantId },
    data: {
      status: "PENDING_SIGNATURE",
    },
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  // Dispatch notification to admins/managers
  const tenantMemberships = await prisma.tenantMembership.findMany({
    where: { tenantId, role: { in: ["owner", "admin", "manager"] } },
    select: { userId: true },
  });
  const adminUserIds = tenantMemberships.map((m) => m.userId);

  if (adminUserIds.length > 0) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: adminUserIds,
      type: "lien_waiver_signature_requested",
      title: `Lien Waiver Signature Requested`,
      message: `${updated.type} Lien Waiver for $${Number(updated.amount).toLocaleString()} on project "${updated.project.name}" is pending signature.`,
      link: `/projects/${updated.projectId}/lien-waivers`,
      preferenceKey: "notifyDocumentApproval",
    });
  }

  return {
    data: {
      ...updated,
      documentUrl: await resolveWaiverDocumentUrl(updated.documentUrl),
      amount: Number(updated.amount),
    },
  };
};

export const signLienWaiver = async (
  id: string,
  tenantId: string,
  userId: string,
  data: SignLienWaiverInput,
) => {
  const waiver = await prisma.lienWaiver.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: { project: { select: { id: true, name: true } } },
  });

  if (!waiver) {
    return { error: "NOT_FOUND" as const };
  }

  if (waiver.status === "SIGNED") {
    return { error: "ALREADY_SIGNED" as const };
  }

  const updated = await prisma.lienWaiver.update({
    where: { id, tenantId },
    data: {
      status: "SIGNED",
    },
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  // Dispatch notification of signed waiver
  const tenantMemberships = await prisma.tenantMembership.findMany({
    where: { tenantId, role: { in: ["owner", "admin", "manager"] } },
    select: { userId: true },
  });
  const adminUserIds = tenantMemberships.map((m) => m.userId);

  if (adminUserIds.length > 0) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: adminUserIds,
      type: "lien_waiver_signed",
      title: `Lien Waiver Signed: ${data.signerName}`,
      message: `${updated.type} Lien Waiver for $${Number(updated.amount).toLocaleString()} on "${updated.project.name}" has been signed by ${data.signerName}${data.signerTitle ? ` (${data.signerTitle})` : ""}.`,
      link: `/projects/${updated.projectId}/lien-waivers`,
      preferenceKey: "notifyDocumentApproval",
    });
  }

  return {
    data: {
      ...updated,
      documentUrl: await resolveWaiverDocumentUrl(updated.documentUrl),
      amount: Number(updated.amount),
    },
  };
};

export const convertLienWaiverToUnconditional = async (
  id: string,
  tenantId: string,
  userId: string,
  _data?: ConvertLienWaiverInput,
) => {
  const waiver = await prisma.lienWaiver.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: { project: { select: { id: true, name: true } } },
  });

  if (!waiver) {
    return { error: "NOT_FOUND" as const };
  }

  if (waiver.type === "UNCONDITIONAL") {
    return { error: "ALREADY_UNCONDITIONAL" as const };
  }

  const updated = await prisma.lienWaiver.update({
    where: { id, tenantId },
    data: {
      type: "UNCONDITIONAL",
      status: waiver.status === "SIGNED" ? "SIGNED" : "PENDING_SIGNATURE",
    },
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  // Re-queue PDF generation for unconditional waiver
  await reportsQueue.add("generate-lien-waiver", {
    tenantId,
    projectId: updated.projectId,
    waiverId: updated.id,
    type: "UNCONDITIONAL",
    amount: Number(updated.amount),
  });

  // Dispatch notification
  const tenantMemberships = await prisma.tenantMembership.findMany({
    where: { tenantId, role: { in: ["owner", "admin", "manager"] } },
    select: { userId: true },
  });
  const adminUserIds = tenantMemberships.map((m) => m.userId);

  if (adminUserIds.length > 0) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: adminUserIds,
      type: "lien_waiver_converted",
      title: `Lien Waiver Converted to Unconditional`,
      message: `Lien Waiver for $${Number(updated.amount).toLocaleString()} on "${updated.project.name}" has been converted to UNCONDITIONAL.`,
      link: `/projects/${updated.projectId}/lien-waivers`,
      preferenceKey: "notifyDocumentApproval",
    });
  }

  return {
    data: {
      ...updated,
      documentUrl: await resolveWaiverDocumentUrl(updated.documentUrl),
      amount: Number(updated.amount),
    },
  };
};

export const rejectLienWaiver = async (
  id: string,
  tenantId: string,
  userId: string,
  data: RejectLienWaiverInput,
) => {
  const waiver = await prisma.lienWaiver.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: { project: { select: { id: true, name: true } } },
  });

  if (!waiver) {
    return { error: "NOT_FOUND" as const };
  }

  const updated = await prisma.lienWaiver.update({
    where: { id, tenantId },
    data: {
      status: "REJECTED",
    },
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  // Notify admins
  const tenantMemberships = await prisma.tenantMembership.findMany({
    where: { tenantId, role: { in: ["owner", "admin", "manager"] } },
    select: { userId: true },
  });
  const adminUserIds = tenantMemberships.map((m) => m.userId);

  if (adminUserIds.length > 0) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: adminUserIds,
      type: "lien_waiver_rejected",
      title: `Lien Waiver Rejected`,
      message: `Lien Waiver for $${Number(updated.amount).toLocaleString()} was rejected. Reason: ${data.reason}`,
      link: `/projects/${updated.projectId}/lien-waivers`,
      preferenceKey: "notifyDocumentApproval",
    });
  }

  return {
    data: {
      ...updated,
      documentUrl: await resolveWaiverDocumentUrl(updated.documentUrl),
      amount: Number(updated.amount),
    },
  };
};

export const deleteLienWaiver = async (id: string, tenantId: string) => {
  const waiver = await prisma.lienWaiver.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!waiver) {
    return { error: "NOT_FOUND" as const };
  }

  await prisma.lienWaiver.update({
    where: { id, tenantId },
    data: { deletedAt: new Date() },
  });

  return { success: true };
};
