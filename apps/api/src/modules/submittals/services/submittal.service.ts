import { prisma, runInTransaction } from "@pillar/database";
import { generateSequence } from "@/common/utils/sequence.util.js";

export const getSubmittals = async (projectId: string, tenantId: string) => {
  const submittals = await prisma.submittal.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
    },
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
    take: 50,
  });

  return { data: submittals };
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

  return { data: submittal };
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
