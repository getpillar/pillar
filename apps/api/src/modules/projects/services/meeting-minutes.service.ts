import { runInTransaction, prisma, Prisma } from "@pillar/database";
import { generateSequence } from "@/common/utils/sequence.util.js";
import {
  buildPaginationMeta,
  findActiveProject,
  normalizePagination,
} from "@/modules/projects/services/projects.util.js";

export const getMeetings = async (
  projectId: string,
  tenantId: string,
  options?: {
    page?: number;
    limit?: number;
    status?: string;
    meetingType?: string;
    search?: string;
  },
) => {
  const project = await findActiveProject(projectId, tenantId);
  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const { page, limit, skip } = normalizePagination(options, { limit: 20 });
  const search = options?.search?.trim();

  const where: Prisma.MeetingMinutesWhereInput = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(options?.status && { status: options.status }),
    ...(options?.meetingType && { meetingType: options.meetingType }),
    ...(search && {
      OR: [
        { title: { contains: search, mode: "insensitive" } },
        { meetingNumber: { contains: search, mode: "insensitive" } },
      ],
    }),
  };

  const [meetings, total] = await Promise.all([
    prisma.meetingMinutes.findMany({
      where,
      include: {
        creator: { select: { id: true, name: true, avatarUrl: true } },
        _count: {
          select: {
            actionItems: { where: { deletedAt: null } },
          },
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
      skip,
      take: limit,
    }),
    prisma.meetingMinutes.count({ where }),
  ]);

  return {
    data: {
      items: meetings,
      meta: buildPaginationMeta(page, limit, total),
    },
  };
};

export const getMeetingById = async (id: string, tenantId: string) => {
  const meeting = await prisma.meetingMinutes.findFirst({
    where: { id, tenantId, deletedAt: null },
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
    return { error: "NOT_FOUND" as const };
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

  const project = await findActiveProject(projectId, tenantId);

  if (!project) {
    return { error: "NOT_FOUND" as const };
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
  const {
    status: _blockedStatus,
    projectId: _blockedProjectId,
    tenantId: _blockedTenantId,
    id: _blockedId,
    createdBy: _blockedCreatedBy,
    deletedAt: _blockedDeletedAt,
    ...rest
  } = data;

  const updateData: Record<string, unknown> = { ...rest };
  if (typeof data.date === "string") updateData.date = new Date(data.date);

  const result = await prisma.meetingMinutes.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  const updated = await prisma.meetingMinutes.findFirst({
    where: { id, tenantId, deletedAt: null },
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
  const deleted = await runInTransaction(async (tx) => {
    const now = new Date();
    const result = await tx.meetingMinutes.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: { deletedAt: now },
    });

    if (result.count === 0) {
      return false;
    }

    await tx.meetingActionItem.updateMany({
      where: { meetingId: id, tenantId, deletedAt: null },
      data: { deletedAt: now },
    });

    return true;
  });

  if (!deleted) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: true };
};

export const publishMeeting = async (id: string, tenantId: string) => {
  const existing = await prisma.meetingMinutes.findFirst({
    where: { id, tenantId, deletedAt: null },
    select: { id: true, status: true },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  if (existing.status !== "draft") {
    return {
      error: "INVALID_STATE" as const,
      message: "Only draft meetings can be published",
    };
  }

  const result = await prisma.meetingMinutes.updateMany({
    where: { id, tenantId, deletedAt: null, status: "draft" },
    data: { status: "published" },
  });

  if (result.count === 0) {
    return {
      error: "INVALID_STATE" as const,
      message: "Only draft meetings can be published",
    };
  }

  const updated = await prisma.meetingMinutes.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  return { data: updated };
};

export const createActionItem = async (
  meetingId: string,
  tenantId: string,
  data: { description: string; [key: string]: unknown },
) => {
  const meeting = await prisma.meetingMinutes.findFirst({
    where: { id: meetingId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!meeting) {
    return { error: "NOT_FOUND" as const };
  }

  const actionItem = await prisma.meetingActionItem.create({
    data: {
      ...data,
      tenantId,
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
    where: { id: meetingId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!meeting) {
    return { error: "NOT_FOUND" as const };
  }

  const {
    id: _blockedId,
    tenantId: _blockedTenantId,
    meetingId: _blockedMeetingId,
    deletedAt: _blockedDeletedAt,
    ...rest
  } = data;

  const updateData: Record<string, unknown> = { ...rest };
  if (typeof data.dueDate === "string")
    updateData.dueDate = new Date(data.dueDate);

  if (data.status === "completed") {
    updateData.completedAt = new Date();
  } else if (data.status) {
    updateData.completedAt = null;
  }

  const result = await prisma.meetingActionItem.updateMany({
    where: { id: actionId, meetingId, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  const updated = await prisma.meetingActionItem.findFirst({
    where: { id: actionId, meetingId, tenantId, deletedAt: null },
    include: {
      assignee: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const deleteActionItem = async (
  actionId: string,
  meetingId: string,
  tenantId: string,
) => {
  const meeting = await prisma.meetingMinutes.findFirst({
    where: { id: meetingId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!meeting) {
    return { error: "NOT_FOUND" as const };
  }

  const result = await prisma.meetingActionItem.updateMany({
    where: { id: actionId, meetingId, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: true };
};
