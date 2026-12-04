import path from "node:path";
import type { Readable } from "node:stream";
import { runInTransaction, prisma } from "@pillar/database";
import { notifyUsers } from "@/common/integrations/notifications.js";
import { notifyMentions } from "@/modules/notifications/services/mention.service.js";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { resolveAssignee } from "@/modules/rfis/services/rfi-routing.service.js";
import { storageService } from "@/common/services/storage.service.js";
import { prepareValidatedUploadStream } from "@/common/utils/upload-security.util.js";
import type { Prisma } from "@pillar/database";
import { Role } from "@pillar/shared";
import { getUserAllowedProjectIds } from "@/plugins/rbac.plugin.js";

const VALID_TRANSITIONS: Record<string, string[]> = {
  draft: ["open", "void"],
  open: ["under_review", "answered", "void"],
  under_review: ["answered", "open", "void"],
  answered: ["closed", "open"],
  closed: [],
  void: [],
};

function canTransition(from: string, to: string): boolean {
  // eslint-disable-next-line security/detect-object-injection
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

async function generateRFINumber(
  tx: Prisma.TransactionClient,
  projectId: string,
): Promise<string> {
  return generateSequence(tx, projectId, "RFI", "", 3);
}

export const getRFIs = async (params: {
  projectId: string;
  tenantId: string;
  status?: string;
  ballInCourt?: string;
  priority?: string;
  assignedToId?: string;
  search?: string;
  page?: number;
  limit?: number;
}) => {
  const { projectId, tenantId, page, limit, search, ...query } = params;

  const where: Record<string, unknown> = {
    projectId,
    tenantId,
    deletedAt: null,
  };
  if (query.status) where.status = query.status;
  if (query.ballInCourt) where.ballInCourt = query.ballInCourt;
  if (query.priority) where.priority = query.priority;
  if (query.assignedToId) where.assignedToId = query.assignedToId;
  if (search && search.trim()) {
    where.OR = [
      { subject: { contains: search.trim(), mode: "insensitive" } },
      { question: { contains: search.trim(), mode: "insensitive" } },
      { rfiNumber: { contains: search.trim(), mode: "insensitive" } },
    ];
  }

  const safePage = page && page > 0 ? page : 1;
  const safeLimit = limit && limit > 0 ? Math.min(limit, 100) : 50;
  const skip = (safePage - 1) * safeLimit;

  const [rfis, total] = await Promise.all([
    prisma.rFI.findMany({
      where,
      include: {
        assignedTo: { select: { id: true, name: true, email: true } },
        creator: { select: { id: true, name: true } },
        _count: { select: { responses: true, attachments: true } },
      },
      orderBy: [{ status: "asc" }, { dateRequired: "asc" }],
      skip,
      take: safeLimit,
    }),
    prisma.rFI.count({ where }),
  ]);

  const now = new Date();
  const enriched = rfis.map((rfi) => {
    const daysUntilDue = Math.ceil(
      (new Date(rfi.dateRequired).getTime() - now.getTime()) /
        (1000 * 60 * 60 * 24),
    );
    return {
      ...rfi,
      daysUntilDue,
      isOverdue:
        daysUntilDue < 0 &&
        !["closed", "void", "answered"].includes(rfi.status),
      responseCount: rfi._count.responses,
      attachmentCount: rfi._count.attachments,
    };
  });

  return {
    data: enriched,
    items: enriched,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
    },
    meta: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
};

export const getRFIById = async (
  id: string,
  tenantId: string,
  options?: { responsePage?: number; responseLimit?: number },
) => {
  const responseLimit = Math.min(
    100,
    Math.max(1, options?.responseLimit ?? 50),
  );
  const responsePage = Math.max(1, options?.responsePage ?? 1);
  const skip = (responsePage - 1) * responseLimit;

  const rfi = await prisma.rFI.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      project: { select: { id: true, name: true } },
      assignedTo: { select: { id: true, name: true, email: true } },
      answeredBy: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
      responses: {
        include: { responder: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
        where: { deletedAt: null },
        skip,
        take: responseLimit,
      },
      attachments: {
        include: { uploader: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" },
        where: { deletedAt: null },
        take: 50,
      },
      distributions: {
        include: { user: { select: { id: true, name: true, email: true } } },
        where: { deletedAt: null },
        take: 50,
      },
      _count: {
        select: {
          responses: { where: { deletedAt: null } },
          attachments: { where: { deletedAt: null } },
          distributions: { where: { deletedAt: null } },
        },
      },
    },
  });

  if (!rfi) {
    return { error: "NOT_FOUND" };
  }

  const now = new Date();
  const daysUntilDue = Math.ceil(
    (new Date(rfi.dateRequired).getTime() - now.getTime()) /
      (1000 * 60 * 60 * 24),
  );

  const formattedAttachments = rfi.attachments.map((att) => ({
    ...att,
    downloadUrl: `/api/v1/rfis/${rfi.id}/attachments/${att.id}/download`,
    fileUrl:
      att.fileUrl.startsWith("http://") || att.fileUrl.startsWith("https://")
        ? att.fileUrl
        : `/api/v1/rfis/${rfi.id}/attachments/${att.id}/download`,
  }));

  return {
    data: {
      ...rfi,
      attachments: formattedAttachments,
      daysUntilDue,
      isOverdue: daysUntilDue < 0 && !["closed", "void"].includes(rfi.status),
    },
  };
};

export const getRFIResponses = async (
  rfiId: string,
  tenantId: string,
  options?: { page?: number; limit?: number },
) => {
  const rfi = await prisma.rFI.findFirst({
    where: { id: rfiId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!rfi) {
    return { error: "NOT_FOUND" as const };
  }

  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.min(100, Math.max(1, options?.limit ?? 50));
  const skip = (page - 1) * limit;

  const where = {
    rfiId,
    tenantId,
    deletedAt: null,
  };

  const [items, total] = await Promise.all([
    prisma.rFIResponse.findMany({
      where,
      include: {
        responder: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "asc" },
      skip,
      take: limit,
    }),
    prisma.rFIResponse.count({ where }),
  ]);

  return {
    data: {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  };
};

export const createRFI = async (params: {
  tenantId: string;
  userId: string;
  userRole?: Role;
  projectId: string;
  subject: string;
  question: string;
  dateRequired: string;
  distributionUserIds?: string[];
  [key: string]: unknown;
}) => {
  const { tenantId, userId, userRole, distributionUserIds, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId, deletedAt: null },
  });
  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  // Defense-in-depth: Verify project-level membership for non-admin roles
  if (
    userRole &&
    userRole !== Role.Owner &&
    userRole !== Role.Admin &&
    project.createdBy !== userId
  ) {
    const membership = await prisma.projectMember.findFirst({
      where: {
        projectId: body.projectId,
        tenantId,
        userId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!membership) {
      return {
        error: "FORBIDDEN" as const,
        message: "You do not have access to this project",
      };
    }
  }

  const rfi = await runInTransaction(
    async (tx) => {
      const rfiNumber = await generateRFINumber(tx, body.projectId);

      // Auto-routing based on Spec Section
      let { assignedToId, ballInCourt } = body as typeof body & {
        assignedToId?: string;
        ballInCourt?: string;
      };
      if (!assignedToId && body.specSection) {
        const rule = await resolveAssignee(
          body.projectId,
          body.specSection as string,
          tenantId,
        );
        if (rule) {
          assignedToId = rule.assigneeId;
          ballInCourt = rule.defaultBallInCourt || ballInCourt;
        }
      }

      return tx.rFI.create({
        data: {
          ...body,
          rfiNumber,
          tenantId,
          createdBy: userId,
          dateRequired: new Date(body.dateRequired as string),
          assignedToId,
          ballInCourt: ballInCourt || "contractor",
          distributions: distributionUserIds?.length
            ? {
                create: distributionUserIds.map((uid) => ({
                  tenantId,
                  userId: uid,
                })),
              }
            : undefined,
        },
        include: {
          assignedTo: { select: { id: true, name: true } },
          creator: { select: { id: true, name: true } },
        },
      });
    },
    { isolationLevel: "Serializable" },
  );

  await prisma.activityLog.create({
    data: {
      tenantId,
      projectId: body.projectId,
      userId,
      action: "created",
      entityType: "rfi",
      entityId: rfi.id,
      entityName: `RFI-${rfi.rfiNumber}: ${body.subject}`,
    },
  });

  const notifyIds = [rfi.assignedToId, ...(distributionUserIds || [])].filter(
    Boolean,
  ) as string[];

  await notifyUsers(prisma, {
    tenantId,
    actorId: userId,
    userIds: notifyIds,
    type: "rfi_assigned",
    title: `RFI-${rfi.rfiNumber}: ${body.subject}`,
    message: "New RFI requires your attention.",
    link: `/projects/${body.projectId}`,
    priority:
      (rfi.priority as "low" | "normal" | "high" | "urgent") || "normal",
    preferenceKey: "notifyRfiAssigned",
  });

  return { data: rfi };
};

export const updateRFI = async (
  id: string,
  tenantId: string,
  userId: string,
  data: Record<string, unknown>,
) => {
  const existing = await prisma.rFI.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  if (existing.status !== "draft" && existing.status !== "open") {
    return { error: "INVALID_STATE" };
  }

  const updateData: Record<string, unknown> = { ...data };
  if (typeof data.dateRequired === "string") {
    updateData.dateRequired = new Date(data.dateRequired);
  }

  const { distributionUserIds, ...dataWithoutDistribution } =
    updateData as Record<string, unknown> & {
      distributionUserIds?: string[];
    };

  const updated = await runInTransaction(async (tx) => {
    if (distributionUserIds !== undefined) {
      await tx.rFIDistribution.deleteMany({ where: { rfiId: id, tenantId } });
      if (distributionUserIds?.length) {
        await tx.rFIDistribution.createMany({
          data: distributionUserIds.map((uid: string) => ({
            tenantId,
            rfiId: id,
            userId: uid,
          })),
        });
      }
    }

    return tx.rFI.update({
      where: { id },
      data: dataWithoutDistribution,
      include: {
        assignedTo: { select: { id: true, name: true } },
        creator: { select: { id: true, name: true } },
      },
    });
  });

  await prisma.activityLog.create({
    data: {
      tenantId: tenantId,
      projectId: existing.projectId,
      userId: userId,
      action: "updated",
      entityType: "rfi",
      entityId: id,
      entityName: `RFI-${existing.rfiNumber}: ${existing.subject}`,
      changes: data as Prisma.InputJsonValue,
    },
  });

  return { data: updated };
};

export const submitRFI = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const rfi = await prisma.rFI.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!rfi) {
    return { error: "NOT_FOUND" };
  }

  if (!canTransition(rfi.status, "open")) {
    return { error: "INVALID_TRANSITION", status: rfi.status };
  }

  const result = await prisma.rFI.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: {
      status: "open",
      dateSubmitted: new Date(),
      ballInCourt: rfi.assignedToId ? "architect" : rfi.ballInCourt,
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.rFI.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  await prisma.activityLog.create({
    data: {
      tenantId: tenantId,
      projectId: rfi.projectId,
      userId: userId,
      action: "submitted",
      entityType: "rfi",
      entityId: id,
      entityName: `RFI-${rfi.rfiNumber}: ${rfi.subject}`,
    },
  });

  return { data: updated };
};

export const respondToRFI = async (
  id: string,
  tenantId: string,
  userId: string,
  params: { response: string; isOfficial?: boolean },
) => {
  const rfi = await prisma.rFI.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!rfi) {
    return { error: "NOT_FOUND" };
  }

  if (!["open", "under_review"].includes(rfi.status)) {
    return { error: "INVALID_STATE" };
  }

  const response = await prisma.rFIResponse.create({
    data: {
      tenantId,
      rfiId: id,
      responderId: userId,
      response: params.response,
      isOfficial: params.isOfficial || false,
    },
    include: {
      responder: { select: { id: true, name: true } },
    },
  });

  const rfiUpdateData: Record<string, unknown> = {
    status: "under_review",
    ballInCourt: "contractor",
  };

  if (params.isOfficial) {
    rfiUpdateData.status = "answered";
    rfiUpdateData.dateAnswered = new Date();
    rfiUpdateData.officialAnswer = params.response;
    rfiUpdateData.answeredById = userId;
  }

  await prisma.rFI.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: rfiUpdateData,
  });

  await prisma.activityLog.create({
    data: {
      tenantId: tenantId,
      projectId: rfi.projectId,
      userId: userId,
      action: params.isOfficial ? "answered" : "commented",
      entityType: "rfi",
      entityId: id,
      entityName: `RFI-${rfi.rfiNumber}: ${rfi.subject}`,
    },
  });

  await notifyUsers(prisma, {
    tenantId: tenantId,
    actorId: userId,
    userIds: [rfi.createdBy, rfi.assignedToId].filter(Boolean) as string[],
    type: "rfi_response",
    title: `RFI-${rfi.rfiNumber}: ${rfi.subject}`,
    message: params.isOfficial
      ? "Official response posted."
      : "New comment added.",
    link: `/projects/${rfi.projectId}`,
    priority:
      (rfi.priority as "low" | "normal" | "high" | "urgent") || "normal",
    preferenceKey: "notifyRfiResponse",
  });

  // Notify any mentioned users
  await notifyMentions(params.response, {
    tenantId,
    actorId: userId,
    projectId: rfi.projectId,
    type: "mention",
    title: `You were mentioned in RFI-${rfi.rfiNumber}`,
    message: `You were mentioned in a response for: ${rfi.subject}`,
    link: `/projects/${rfi.projectId}/rfis/${rfi.id}`,
    priority: "normal",
  });

  return { data: response };
};

export const closeRFI = async (
  id: string,
  tenantId: string,
  userId: string,
  officialAnswer?: string,
) => {
  const rfi = await prisma.rFI.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!rfi) {
    return { error: "NOT_FOUND" };
  }

  if (!canTransition(rfi.status, "closed")) {
    return { error: "INVALID_TRANSITION", status: rfi.status };
  }

  const result = await prisma.rFI.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: {
      status: "closed",
      dateClosed: new Date(),
      officialAnswer: officialAnswer || rfi.officialAnswer,
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.rFI.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  await prisma.activityLog.create({
    data: {
      tenantId: tenantId,
      projectId: rfi.projectId,
      userId: userId,
      action: "closed",
      entityType: "rfi",
      entityId: id,
      entityName: `RFI-${rfi.rfiNumber}: ${rfi.subject}`,
    },
  });

  return { data: updated };
};

export const voidRFI = async (id: string, tenantId: string, userId: string) => {
  const rfi = await prisma.rFI.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!rfi) {
    return { error: "NOT_FOUND" };
  }

  if (!canTransition(rfi.status, "void")) {
    return { error: "INVALID_TRANSITION", status: rfi.status };
  }

  const result = await prisma.rFI.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { status: "void" },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.rFI.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  await prisma.activityLog.create({
    data: {
      tenantId: tenantId,
      projectId: rfi.projectId,
      userId: userId,
      action: "voided",
      entityType: "rfi",
      entityId: id,
      entityName: `RFI-${rfi.rfiNumber}: ${rfi.subject}`,
    },
  });

  return { data: updated };
};

export const deleteRFI = async (id: string, tenantId: string) => {
  const rfi = await prisma.rFI.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!rfi) {
    return { error: "NOT_FOUND" };
  }

  if (rfi.status !== "draft") {
    return { error: "INVALID_STATE" };
  }

  const result = await prisma.rFI.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const getOverdueRFIs = async (
  tenantId: string,
  userId?: string,
  userRole?: Role,
) => {
  const now = new Date();

  const where: Prisma.RFIWhereInput = {
    tenantId,
    deletedAt: null,
    status: { in: ["open", "under_review"] },
    dateRequired: { lt: now },
  };

  if (
    userRole &&
    userRole !== Role.Owner &&
    userRole !== Role.Admin &&
    userId
  ) {
    const allowedProjectIds = await getUserAllowedProjectIds(tenantId, userId);
    where.projectId = { in: allowedProjectIds };
  }

  const overdue = await prisma.rFI.findMany({
    where,
    include: {
      project: { select: { id: true, name: true } },
      assignedTo: { select: { id: true, name: true, email: true } },
      creator: { select: { id: true, name: true } },
    },
    orderBy: { dateRequired: "asc" },
    take: 50,
  });

  const enriched = overdue.map((rfi) => ({
    ...rfi,
    daysOverdue: Math.ceil(
      (now.getTime() - new Date(rfi.dateRequired).getTime()) /
        (1000 * 60 * 60 * 24),
    ),
  }));

  return { data: enriched };
};

export const getRFIsByBallInCourt = async (
  party: string,
  tenantId: string,
  userId?: string,
  userRole?: Role,
) => {
  const where: Prisma.RFIWhereInput = {
    tenantId,
    deletedAt: null,
    ballInCourt: party,
    status: { in: ["open", "under_review"] },
  };

  if (
    userRole &&
    userRole !== Role.Owner &&
    userRole !== Role.Admin &&
    userId
  ) {
    const allowedProjectIds = await getUserAllowedProjectIds(tenantId, userId);
    where.projectId = { in: allowedProjectIds };
  }

  const rfis = await prisma.rFI.findMany({
    where,
    include: {
      project: { select: { id: true, name: true } },
      assignedTo: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
    orderBy: { dateRequired: "asc" },
    take: 50,
  });

  return { data: rfis };
};

export const getRFIStats = async (projectId: string, tenantId: string) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const [total, byStatus, byPriority, avgResponseTime] = await Promise.all([
    prisma.rFI.count({ where: { projectId, tenantId, deletedAt: null } }),
    prisma.rFI.groupBy({
      by: ["status"],
      where: { projectId, tenantId, deletedAt: null },
      _count: true,
    }),
    prisma.rFI.groupBy({
      by: ["priority"],
      where: { projectId, tenantId, deletedAt: null },
      _count: true,
    }),
    prisma.rFI.findMany({
      where: {
        projectId,
        tenantId,
        deletedAt: null,
        status: { in: ["answered", "closed"] },
        dateSubmitted: { not: null },
        dateAnswered: { not: null },
      },
      select: { dateSubmitted: true, dateAnswered: true },
    }),
  ]);

  let avgDays = 0;
  if (avgResponseTime.length > 0) {
    const totalDays = avgResponseTime.reduce((sum, rfi) => {
      const days = Math.ceil(
        (rfi.dateAnswered!.getTime() - rfi.dateSubmitted!.getTime()) /
          (1000 * 60 * 60 * 24),
      );
      return sum + days;
    }, 0);
    avgDays = Math.round(totalDays / avgResponseTime.length);
  }

  const now = new Date();
  const overdueCount = await prisma.rFI.count({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      status: { in: ["open", "under_review"] },
      dateRequired: { lt: now },
    },
  });

  return {
    data: {
      total,
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
      byPriority: Object.fromEntries(
        byPriority.map((p) => [p.priority, p._count]),
      ),
      averageResponseTimeDays: avgDays,
      overdueCount,
    },
  };
};

// RFI Attachments

export const uploadRFIAttachment = async (params: {
  rfiId: string;
  tenantId: string;
  userId: string;
  filename: string;
  mimetype: string;
  stream: Readable;
  description?: string;
}) => {
  const { rfiId, tenantId, userId, filename, mimetype, stream, description } =
    params;

  const rfi = await prisma.rFI.findFirst({
    where: { id: rfiId, tenantId, deletedAt: null },
    select: { id: true, projectId: true },
  });

  if (!rfi) {
    return { error: "NOT_FOUND" as const };
  }

  const { validatedStream, resolvedMimeType } =
    await prepareValidatedUploadStream({
      stream,
      filename,
      contentType: mimetype,
      tenantId,
    });

  const safeFileName = path.basename(filename).replace(/[^a-zA-Z0-9_.-]/g, "_");

  const { storagePath, sizeBytes } = await storageService.saveFile({
    tenantId,
    projectId: rfi.projectId,
    documentId: `rfi_${rfi.id}`,
    versionNumber: 1,
    fileName: safeFileName,
    stream: validatedStream,
    mimeType: resolvedMimeType,
  });

  const attachment = await prisma.rFIAttachment.create({
    data: {
      tenantId,
      rfiId: rfi.id,
      fileName: filename,
      fileUrl: storagePath,
      fileType: resolvedMimeType,
      fileSize: sizeBytes,
      description: description || null,
      uploadedBy: userId,
    },
    include: {
      uploader: { select: { id: true, name: true } },
    },
  });

  return {
    data: {
      ...attachment,
      downloadUrl: `/api/v1/rfis/${rfi.id}/attachments/${attachment.id}/download`,
    },
  };
};

export const createRFIAttachment = async (params: {
  rfiId: string;
  tenantId: string;
  userId: string;
  fileName: string;
  fileUrl: string;
  fileType: string;
  fileSize: number;
  description?: string;
}) => {
  const {
    rfiId,
    tenantId,
    userId,
    fileName,
    fileUrl,
    fileType,
    fileSize,
    description,
  } = params;

  const rfi = await prisma.rFI.findFirst({
    where: { id: rfiId, tenantId, deletedAt: null },
    select: { id: true, projectId: true },
  });

  if (!rfi) {
    return { error: "NOT_FOUND" as const };
  }

  const attachment = await prisma.rFIAttachment.create({
    data: {
      tenantId,
      rfiId: rfi.id,
      fileName,
      fileUrl,
      fileType,
      fileSize,
      description: description || null,
      uploadedBy: userId,
    },
    include: {
      uploader: { select: { id: true, name: true } },
    },
  });

  return {
    data: {
      ...attachment,
      downloadUrl: `/api/v1/rfis/${rfi.id}/attachments/${attachment.id}/download`,
    },
  };
};

export const getRFIAttachments = async (rfiId: string, tenantId: string) => {
  const rfi = await prisma.rFI.findFirst({
    where: { id: rfiId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!rfi) {
    return { error: "NOT_FOUND" as const };
  }

  const attachments = await prisma.rFIAttachment.findMany({
    where: { rfiId, tenantId, deletedAt: null },
    include: {
      uploader: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return {
    data: attachments.map((att) => ({
      ...att,
      downloadUrl: `/api/v1/rfis/${rfiId}/attachments/${att.id}/download`,
      fileUrl:
        att.fileUrl.startsWith("http://") || att.fileUrl.startsWith("https://")
          ? att.fileUrl
          : `/api/v1/rfis/${rfiId}/attachments/${att.id}/download`,
    })),
  };
};

export const getRFIAttachmentFileStream = async (params: {
  rfiId: string;
  attachmentId: string;
  tenantId: string;
}) => {
  const { rfiId, attachmentId, tenantId } = params;

  const attachment = await prisma.rFIAttachment.findFirst({
    where: { id: attachmentId, rfiId, tenantId, deletedAt: null },
  });

  if (!attachment) {
    return { error: "NOT_FOUND" as const };
  }

  if (
    attachment.fileUrl.startsWith("http://") ||
    attachment.fileUrl.startsWith("https://")
  ) {
    return {
      data: {
        redirectUrl: attachment.fileUrl,
        filename: attachment.fileName,
        mimeType: attachment.fileType,
        sizeBytes: attachment.fileSize,
      },
    };
  }

  const exists = await storageService.fileExists(attachment.fileUrl);
  if (!exists) {
    return { error: "PHYSICAL_FILE_MISSING" as const };
  }

  const stream = await storageService.getFileStream(attachment.fileUrl);

  return {
    data: {
      stream,
      filename: attachment.fileName,
      mimeType: attachment.fileType,
      sizeBytes: attachment.fileSize,
    },
  };
};

export const deleteRFIAttachment = async (params: {
  rfiId: string;
  attachmentId: string;
  tenantId: string;
  userId?: string;
}) => {
  const { rfiId, attachmentId, tenantId } = params;

  const attachment = await prisma.rFIAttachment.findFirst({
    where: { id: attachmentId, rfiId, tenantId, deletedAt: null },
  });

  if (!attachment) {
    return { error: "NOT_FOUND" as const };
  }

  await prisma.rFIAttachment.updateMany({
    where: { id: attachmentId, rfiId, tenantId },
    data: { deletedAt: new Date() },
  });

  return { data: { success: true } };
};
