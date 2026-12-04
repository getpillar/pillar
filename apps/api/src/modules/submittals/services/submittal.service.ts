import path from "node:path";
import type { Readable } from "node:stream";
import { prisma, runInTransaction } from "@pillar/database";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { storageService } from "@/common/services/storage.service.js";
import { prepareValidatedUploadStream } from "@/common/utils/upload-security.util.js";

export const getSubmittals = async (
  projectId: string,
  tenantId: string,
  options?: {
    status?: string;
    type?: string;
    ballInCourt?: string;
    priority?: string;
    assignedToId?: string;
    search?: string;
    page?: number;
    limit?: number;
  },
) => {
  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.min(100, Math.max(1, options?.limit ?? 50));
  const skip = (page - 1) * limit;

  const where = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(options?.status && { status: options.status }),
    ...(options?.type && { type: options.type }),
    ...(options?.ballInCourt && { ballInCourt: options.ballInCourt }),
    ...(options?.priority && { priority: options.priority }),
    ...(options?.assignedToId && { assignedToId: options.assignedToId }),
    ...(options?.search && {
      OR: [
        { title: { contains: options.search, mode: "insensitive" as const } },
        {
          submittalNumber: {
            contains: options.search,
            mode: "insensitive" as const,
          },
        },
        {
          specSection: {
            contains: options.search,
            mode: "insensitive" as const,
          },
        },
      ],
    }),
  };

  const [submittals, total] = await Promise.all([
    prisma.submittal.findMany({
      where,
      include: {
        assignedTo: { select: { id: true, name: true, avatarUrl: true } },
        creator: { select: { id: true, name: true, avatarUrl: true } },
        reviewedBy: { select: { id: true, name: true, avatarUrl: true } },
        attachments: { where: { deletedAt: null } },
        approvalSteps: {
          orderBy: { stepNumber: "asc" },
          include: {
            assignee: { select: { id: true, name: true, avatarUrl: true } },
          },
        },
        distributions: {
          include: { user: { select: { id: true, name: true, email: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.submittal.count({ where }),
  ]);

  const now = new Date();
  const enriched = submittals.map((sub) => {
    let daysUntilDue: number | null = null;
    let isOverdue = false;
    if (sub.dueDate) {
      const due = new Date(sub.dueDate);
      const diffMs = due.getTime() - now.getTime();
      daysUntilDue = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
      const closedStatuses = ["approved", "approved_as_noted", "closed"];
      isOverdue = daysUntilDue < 0 && !closedStatuses.includes(sub.status);
    }
    return {
      ...sub,
      daysUntilDue,
      isOverdue,
    };
  });

  const totalPages = Math.ceil(total / limit) || 1;

  return {
    data: enriched,
    items: enriched,
    pagination: {
      page,
      limit,
      total,
      totalPages,
    },
    meta: {
      page,
      limit,
      total,
      totalPages,
    },
  };
};

export const getSubmittalStats = async (
  projectId: string,
  tenantId: string,
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const submittals = await prisma.submittal.findMany({
    where: { projectId, tenantId, deletedAt: null },
    select: {
      status: true,
      type: true,
      ballInCourt: true,
      dueDate: true,
      dateSubmitted: true,
      dateReviewed: true,
    },
  });

  const now = new Date();
  const total = submittals.length;
  let overdue = 0;
  const byStatus: Record<string, number> = {};
  const byType: Record<string, number> = {};
  const byBallInCourt: Record<string, number> = {};

  let totalReviewDays = 0;
  let reviewedCount = 0;

  for (const s of submittals) {
    byStatus[s.status] = (byStatus[s.status] || 0) + 1;
    byType[s.type] = (byType[s.type] || 0) + 1;
    if (s.ballInCourt) {
      byBallInCourt[s.ballInCourt] = (byBallInCourt[s.ballInCourt] || 0) + 1;
    }

    const closedStatuses = ["approved", "approved_as_noted", "closed"];
    if (
      s.dueDate &&
      new Date(s.dueDate) < now &&
      !closedStatuses.includes(s.status)
    ) {
      overdue++;
    }

    if (s.dateSubmitted && s.dateReviewed) {
      const diffDays =
        (new Date(s.dateReviewed).getTime() -
          new Date(s.dateSubmitted).getTime()) /
        (1000 * 60 * 60 * 24);
      if (diffDays >= 0) {
        totalReviewDays += diffDays;
        reviewedCount++;
      }
    }
  }

  const openCount = (byStatus["draft"] || 0) + (byStatus["open"] || 0);
  const underReviewCount = byStatus["under_review"] || 0;
  const approvedCount =
    (byStatus["approved"] || 0) + (byStatus["approved_as_noted"] || 0);
  const rejectedCount =
    (byStatus["rejected"] || 0) + (byStatus["revise_and_resubmit"] || 0);
  const closedCount = byStatus["closed"] || 0;
  const avgReviewDays =
    reviewedCount > 0
      ? Math.round((totalReviewDays / reviewedCount) * 10) / 10
      : 0;

  return {
    data: {
      totalCount: total,
      openCount,
      underReviewCount,
      approvedCount,
      rejectedCount,
      overdueCount: overdue,
      avgReviewDays,
      total,
      open: openCount + underReviewCount,
      closed: closedCount,
      overdue,
      byStatus,
      byType,
      byBallInCourt,
    },
  };
};

export const getSubmittalById = async (id: string, tenantId: string) => {
  const submittal = await prisma.submittal.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      project: { select: { id: true, name: true } },
      assignedTo: { select: { id: true, name: true, avatarUrl: true } },
      creator: { select: { id: true, name: true, avatarUrl: true } },
      reviewedBy: { select: { id: true, name: true, avatarUrl: true } },
      attachments: {
        include: {
          uploader: { select: { id: true, name: true } },
        },
        where: { deletedAt: null },
      },
      approvalSteps: {
        orderBy: { stepNumber: "asc" },
        include: {
          assignee: { select: { id: true, name: true, avatarUrl: true } },
        },
      },
      distributions: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      previousSubmittal: {
        select: {
          id: true,
          submittalNumber: true,
          revisionNumber: true,
          status: true,
        },
      },
      revisions: {
        select: {
          id: true,
          submittalNumber: true,
          revisionNumber: true,
          status: true,
          createdAt: true,
        },
        orderBy: { revisionNumber: "asc" },
      },
    },
  });

  if (!submittal) {
    return { error: "NOT_FOUND" };
  }

  const formattedAttachments = submittal.attachments.map((att) => ({
    ...att,
    downloadUrl: `/api/v1/submittals/${submittal.id}/attachments/${att.id}/download`,
    fileUrl:
      att.fileUrl.startsWith("http://") || att.fileUrl.startsWith("https://")
        ? att.fileUrl
        : `/api/v1/submittals/${submittal.id}/attachments/${att.id}/download`,
  }));

  return {
    data: {
      ...submittal,
      attachments: formattedAttachments,
    },
  };
};

export const createSubmittal = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  title: string;
  description?: string | null;
  type?: string;
  submittalType?: string;
  specSection?: string | null;
  priority?: string | null;
  assignedToId?: string | null;
  dueDate?: string | Date;
  leadTimeDays?: number | null;
  leadTimeWeeks?: number;
  packageNumber?: string;
  requiredOnSiteDate?: string | Date | null;
}) => {
  const { tenantId, userId, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const submittalType = (body.type ||
    body.submittalType ||
    "product_data") as string;
  const dueDate = body.dueDate
    ? new Date(body.dueDate as string | number | Date)
    : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  const leadTimeDays =
    body.leadTimeDays !== undefined && body.leadTimeDays !== null
      ? body.leadTimeDays
      : body.leadTimeWeeks !== undefined
        ? Number(body.leadTimeWeeks) * 7
        : undefined;

  const submittal = await runInTransaction(async (tx) => {
    const submittalNumber = await generateSequence(
      tx,
      body.projectId,
      "SUBMITTAL",
      "SUB",
      3,
    );

    return tx.submittal.create({
      data: {
        tenantId,
        projectId: body.projectId,
        submittalNumber,
        title: body.title,
        description: body.description === null ? undefined : body.description,
        type: submittalType,
        specSection: body.specSection === null ? undefined : body.specSection,
        priority: body.priority || "normal",
        assignedToId:
          body.assignedToId === null ? undefined : body.assignedToId,
        dueDate,
        leadTimeDays,
        requiredOnSiteDate: body.requiredOnSiteDate
          ? new Date(body.requiredOnSiteDate as string | number | Date)
          : undefined,
        createdBy: userId,
      },
      include: {
        assignedTo: { select: { id: true, name: true, avatarUrl: true } },
        creator: { select: { id: true, name: true, avatarUrl: true } },
        reviewedBy: { select: { id: true, name: true, avatarUrl: true } },
        attachments: { where: { deletedAt: null } },
        approvalSteps: true,
        distributions: true,
      },
    });
  });

  return { data: submittal };
};

export const updateSubmittal = async (
  id: string,
  tenantId: string,
  userId: string,
  data: Record<string, unknown>,
) => {
  const existing = await prisma.submittal.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const updateData: Record<string, unknown> = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.type !== undefined) updateData.type = data.type;
  if (data.specSection !== undefined) updateData.specSection = data.specSection;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.priority !== undefined) updateData.priority = data.priority;
  if (data.assignedToId !== undefined)
    updateData.assignedToId = data.assignedToId;
  if (data.ballInCourt !== undefined) updateData.ballInCourt = data.ballInCourt;
  if (data.dueDate !== undefined)
    updateData.dueDate = data.dueDate
      ? new Date(data.dueDate as string | number | Date)
      : null;
  if (data.leadTimeDays !== undefined)
    updateData.leadTimeDays = data.leadTimeDays;
  if (data.requiredOnSiteDate !== undefined)
    updateData.requiredOnSiteDate = data.requiredOnSiteDate
      ? new Date(data.requiredOnSiteDate as string | number | Date)
      : null;
  if (data.officialResponse !== undefined)
    updateData.officialResponse = data.officialResponse;

  if (data.status && data.status !== existing.status) {
    const reviewStatuses = [
      "approved",
      "approved_as_noted",
      "rejected",
      "revise_and_resubmit",
      "closed",
    ];
    if (reviewStatuses.includes(data.status as string)) {
      updateData.dateReviewed = new Date();
      updateData.reviewedById = userId;
    }
    if (data.status === "closed") {
      updateData.dateClosed = new Date();
    }
  }

  const updated = await prisma.submittal.update({
    where: { id },
    data: updateData,
    include: {
      assignedTo: { select: { id: true, name: true, avatarUrl: true } },
      creator: { select: { id: true, name: true, avatarUrl: true } },
      reviewedBy: { select: { id: true, name: true, avatarUrl: true } },
      attachments: { where: { deletedAt: null } },
      approvalSteps: {
        orderBy: { stepNumber: "asc" },
        include: {
          assignee: { select: { id: true, name: true, avatarUrl: true } },
        },
      },
      distributions: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
    },
  });

  return { data: updated };
};

export const deleteSubmittal = async (id: string, tenantId: string) => {
  const result = await prisma.submittal.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

// Submittal Attachments

export const uploadSubmittalAttachment = async (params: {
  submittalId: string;
  tenantId: string;
  userId: string;
  filename: string;
  mimetype: string;
  stream: Readable;
  description?: string;
}) => {
  const {
    submittalId,
    tenantId,
    userId,
    filename,
    mimetype,
    stream,
    description,
  } = params;

  const submittal = await prisma.submittal.findFirst({
    where: { id: submittalId, tenantId, deletedAt: null },
    select: { id: true, projectId: true },
  });

  if (!submittal) {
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
    projectId: submittal.projectId,
    documentId: `submittal_${submittal.id}`,
    versionNumber: 1,
    fileName: safeFileName,
    stream: validatedStream,
    mimeType: resolvedMimeType,
  });

  const attachment = await prisma.submittalAttachment.create({
    data: {
      tenantId,
      submittalId: submittal.id,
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
      downloadUrl: `/api/v1/submittals/${submittal.id}/attachments/${attachment.id}/download`,
    },
  };
};

export const createSubmittalAttachment = async (params: {
  submittalId: string;
  tenantId: string;
  userId: string;
  fileName: string;
  fileUrl: string;
  fileType: string;
  fileSize: number;
  description?: string;
}) => {
  const {
    submittalId,
    tenantId,
    userId,
    fileName,
    fileUrl,
    fileType,
    fileSize,
    description,
  } = params;

  const submittal = await prisma.submittal.findFirst({
    where: { id: submittalId, tenantId, deletedAt: null },
    select: { id: true, projectId: true },
  });

  if (!submittal) {
    return { error: "NOT_FOUND" as const };
  }

  const attachment = await prisma.submittalAttachment.create({
    data: {
      tenantId,
      submittalId: submittal.id,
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
      downloadUrl: `/api/v1/submittals/${submittal.id}/attachments/${attachment.id}/download`,
    },
  };
};

export const getSubmittalAttachments = async (
  submittalId: string,
  tenantId: string,
) => {
  const submittal = await prisma.submittal.findFirst({
    where: { id: submittalId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!submittal) {
    return { error: "NOT_FOUND" as const };
  }

  const attachments = await prisma.submittalAttachment.findMany({
    where: { submittalId, tenantId, deletedAt: null },
    include: {
      uploader: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return {
    data: attachments.map((att) => ({
      ...att,
      downloadUrl: `/api/v1/submittals/${submittalId}/attachments/${att.id}/download`,
      fileUrl:
        att.fileUrl.startsWith("http://") || att.fileUrl.startsWith("https://")
          ? att.fileUrl
          : `/api/v1/submittals/${submittalId}/attachments/${att.id}/download`,
    })),
  };
};

export const getSubmittalAttachmentFileStream = async (params: {
  submittalId: string;
  attachmentId: string;
  tenantId: string;
}) => {
  const { submittalId, attachmentId, tenantId } = params;

  const attachment = await prisma.submittalAttachment.findFirst({
    where: { id: attachmentId, submittalId, tenantId, deletedAt: null },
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

export const deleteSubmittalAttachment = async (params: {
  submittalId: string;
  attachmentId: string;
  tenantId: string;
  userId?: string;
}) => {
  const { submittalId, attachmentId, tenantId } = params;

  const attachment = await prisma.submittalAttachment.findFirst({
    where: { id: attachmentId, submittalId, tenantId, deletedAt: null },
  });

  if (!attachment) {
    return { error: "NOT_FOUND" as const };
  }

  await prisma.submittalAttachment.updateMany({
    where: { id: attachmentId, submittalId, tenantId },
    data: { deletedAt: new Date() },
  });

  return { data: { success: true } };
};
