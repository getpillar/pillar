import { runInTransaction, prisma, Prisma } from "@pillar/database";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { logger } from "@/common/logger.js";

export const getMeetings = async (projectId: string, tenantId: string) => {
  const meetings = await prisma.meetingMinutes.findMany({
    where: { projectId, tenantId },
    include: {
      creator: { select: { id: true, name: true, avatarUrl: true } },
      _count: {
        select: { actionItems: true },
      },
      actionItems: {
        where: {
          status: { notIn: ["completed", "cancelled"] },
          deletedAt: null,
        },
        select: { id: true },
      },
    },
    orderBy: { date: "desc" },
    take: 50,
  });

  return { data: meetings };
};

export const getMeetingById = async (id: string, tenantId: string) => {
  const meeting = await prisma.meetingMinutes.findFirst({
    where: { id, tenantId },
    include: {
      project: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true, avatarUrl: true } },
      actionItems: {
        include: {
          assignee: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "asc" },
        where: { deletedAt: null },
      },
    },
  });

  if (!meeting) {
    return { error: "NOT_FOUND" };
  }

  return { data: meeting };
};

export const createMeeting = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  title: string;
  meetingType: string;
  date: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  attendees?: Array<{
    name: string;
    company?: string;
    role?: string;
    email?: string;
    isPresent: boolean;
  }>;
  agenda?: string;
  notes?: string;
  status?: string;
}) => {
  const { tenantId, userId, projectId, attendees = [], ...rest } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const meeting = await runInTransaction(async (tx) => {
    const meetingNumber = await generateSequence(
      tx,
      projectId,
      "MEETING",
      "MTG",
    );

    return tx.meetingMinutes.create({
      data: {
        ...rest,
        projectId,
        tenantId,
        meetingNumber,
        date: new Date(rest.date),
        // TYPE-CAST-REASON: Prisma JSON field requires InputJsonValue cast
        attendees: attendees as unknown as Prisma.InputJsonValue,
        createdBy: userId,
      },
      include: {
        creator: { select: { id: true, name: true } },
        actionItems: { where: { deletedAt: null } },
      },
    });
  });

  return { data: meeting };
};

export const updateMeeting = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = { ...data };
  if (typeof data.date === "string") updateData.date = new Date(data.date);

  const result = await prisma.meetingMinutes.updateMany({
    where: { id, tenantId },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.meetingMinutes.findFirst({
    where: { id, tenantId },
    include: {
      creator: { select: { id: true, name: true } },
      actionItems: {
        include: {
          assignee: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "asc" },
        where: { deletedAt: null },
      },
    },
  });

  return { data: updated };
};

export const deleteMeeting = async (id: string, tenantId: string) => {
  const result = await prisma.meetingMinutes.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const publishMeeting = async (id: string, tenantId: string) => {
  const result = await prisma.meetingMinutes.updateMany({
    where: { id, tenantId, status: "draft" },
    data: { status: "published" },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.meetingMinutes.findFirst({
    where: { id, tenantId },
  });

  return { data: updated };
};

export const createActionItem = async (
  meetingId: string,
  tenantId: string,
  data: { description: string; [key: string]: unknown },
) => {
  const meeting = await prisma.meetingMinutes.findFirst({
    where: { id: meetingId, tenantId },
  });

  if (!meeting) {
    return { error: "NOT_FOUND" };
  }

  const actionItem = await prisma.meetingActionItem.create({
    data: {
      ...data,
      meetingId,
      dueDate: data.dueDate ? new Date(data.dueDate as string) : undefined,
      completedAt: data.status === "completed" ? new Date() : undefined,
    },
    include: {
      assignee: { select: { id: true, name: true } },
    },
  });

  return { data: actionItem };
};

export const updateActionItem = async (
  actionId: string,
  meetingId: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const meeting = await prisma.meetingMinutes.findFirst({
    where: { id: meetingId, tenantId },
    select: { id: true },
  });

  if (!meeting) {
    return { error: "NOT_FOUND" };
  }

  const updateData: Record<string, unknown> = { ...data };
  if (typeof data.dueDate === "string")
    updateData.dueDate = new Date(data.dueDate);

  if (data.status === "completed") {
    updateData.completedAt = new Date();
  } else if (data.status) {
    updateData.completedAt = null;
  }

  try {
    const updated = await prisma.meetingActionItem.update({
      where: { id: actionId, meetingId },
      data: updateData,
      include: {
        assignee: { select: { id: true, name: true } },
      },
    });
    return { data: updated };
  } catch (e) {
    logger.error(e, "Failed to update action item");
    return { error: "NOT_FOUND" };
  }
};

export const deleteActionItem = async (
  actionId: string,
  meetingId: string,
  tenantId: string,
) => {
  const meeting = await prisma.meetingMinutes.findFirst({
    where: { id: meetingId, tenantId },
    select: { id: true },
  });

  if (!meeting) {
    return { error: "NOT_FOUND" };
  }

  try {
    await prisma.meetingActionItem.delete({
      where: { id: actionId, meetingId },
    });
    return { data: true };
  } catch (e) {
    logger.error(e, "Failed to delete action item");
    return { error: "NOT_FOUND" };
  }
};
