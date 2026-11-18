import { prisma, runInTransaction } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import type {
  CreateToolBoxTalkInput,
  UpdateToolBoxTalkInput,
  AddAttendeeInput,
} from "@pillar/shared";
import { TOOL_BOX_TALK_TEMPLATES } from "@/modules/compliance/domain/tool-box-talk-templates.data.js";
import { generateSequence } from "@/common/utils/sequence.util.js";
import type { ListToolBoxTalksQuery } from "@/modules/compliance/schemas/tool-box-talk.schema.js";

export const getTemplates = async () => {
  return { data: TOOL_BOX_TALK_TEMPLATES };
};

export const getProjectTalks = async (
  projectId: string,
  tenantId: string,
  query: Partial<ListToolBoxTalksQuery> = {},
) => {
  const { status, topic } = query;
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
  const skip = (page - 1) * limit;

  const where: Prisma.ToolBoxTalkWhereInput = {
    projectId,
    tenantId,
    isTemplate: false,
    deletedAt: null,
    ...(status && { status }),
    ...(topic && { topic }),
  };

  const [talks, total] = await Promise.all([
    prisma.toolBoxTalk.findMany({
      where,
      include: {
        _count: { select: { attendees: { where: { deletedAt: null } } } },
      },
      orderBy: { scheduledDate: "desc" },
      skip,
      take: limit,
    }),
    prisma.toolBoxTalk.count({ where }),
  ]);

  const enriched = talks.map((talk) => ({
    ...talk,
    attendeeCount: talk._count.attendees,
    _count: undefined,
  }));

  return {
    data: enriched,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getTalkById = async (id: string, tenantId: string) => {
  const talk = await prisma.toolBoxTalk.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      project: { select: { id: true, name: true } },
      attendees: {
        orderBy: { signedInAt: "asc" },
        where: { deletedAt: null },
      },
    },
  });

  if (!talk) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: { ...talk, attendeeCount: talk.attendees.length } };
};

export const createTalk = async (
  params: CreateToolBoxTalkInput & {
    tenantId: string;
    userId: string;
  },
) => {
  const { tenantId, userId, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: params.projectId, tenantId, deletedAt: null },
  });
  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const talk = await runInTransaction(async (tx) => {
    const talkNumber = await generateSequence(
      tx,
      params.projectId,
      "TOOL_BOX_TALK",
      "TBT",
      3,
    );

    return tx.toolBoxTalk.create({
      data: {
        ...body,
        tenantId,
        projectId: params.projectId,
        title: params.title,
        topic: params.topic,
        content: params.content,
        talkNumber,
        createdBy: userId,
        scheduledDate: new Date(params.scheduledDate),
      },
    });
  });

  return { data: talk };
};

export const createTalkFromTemplate = async (params: {
  tenantId: string;
  userId: string;
  templateTopic: string;
  projectId: string;
  scheduledDate: string;
  scheduledTime?: string;
  location?: string;
}) => {
  const {
    tenantId,
    userId,
    templateTopic,
    projectId,
    scheduledDate,
    scheduledTime,
    location,
  } = params;

  const template = TOOL_BOX_TALK_TEMPLATES.find(
    (t) => t.topic === templateTopic,
  );
  if (!template) {
    return { error: "TEMPLATE_NOT_FOUND" as const };
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
  });
  if (!project) {
    return { error: "PROJECT_NOT_FOUND" as const };
  }

  const talk = await runInTransaction(async (tx) => {
    const talkNumber = await generateSequence(
      tx,
      projectId,
      "TOOL_BOX_TALK",
      "TBT",
      3,
    );

    return tx.toolBoxTalk.create({
      data: {
        tenantId,
        projectId,
        talkNumber,
        title: template.title,
        topic: template.topic,
        content: template.content,
        durationMins: template.durationMins,
        scheduledDate: new Date(scheduledDate),
        scheduledTime,
        location,
        createdBy: userId,
      },
    });
  });

  return { data: talk };
};

export const updateTalk = async (
  id: string,
  tenantId: string,
  body: UpdateToolBoxTalkInput,
) => {
  const updateData: Record<string, unknown> = { ...body };
  if (body.scheduledDate)
    updateData.scheduledDate = new Date(body.scheduledDate);

  const result = await prisma.toolBoxTalk.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  const updated = await prisma.toolBoxTalk.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!updated) {
    return { error: "NOT_FOUND" as const };
  }
  return { data: updated };
};

export const startTalk = async (id: string, tenantId: string) => {
  const result = await prisma.toolBoxTalk.updateMany({
    where: { id, tenantId, status: "scheduled", deletedAt: null },
    data: { status: "in_progress" },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" as const };
  }

  const updated = await prisma.toolBoxTalk.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!updated) {
    return { error: "NOT_FOUND" as const };
  }
  return { data: updated };
};

export const completeTalk = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const result = await prisma.toolBoxTalk.updateMany({
    where: {
      id,
      tenantId,
      status: { in: ["scheduled", "in_progress"] },
      deletedAt: null,
    },
    data: {
      status: "completed",
      conductedAt: new Date(),
      conductedBy: userId,
    },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" as const };
  }

  const updated = await prisma.toolBoxTalk.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      _count: { select: { attendees: { where: { deletedAt: null } } } },
    },
  });
  if (!updated) {
    return { error: "NOT_FOUND" as const };
  }
  return {
    data: { ...updated, attendeeCount: updated._count.attendees },
  };
};

export const deleteTalk = async (id: string, tenantId: string) => {
  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const talkResult = await tx.toolBoxTalk.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: { deletedAt: now },
    });

    if (talkResult.count === 0) {
      return { error: "NOT_FOUND" as const };
    }

    await tx.toolBoxTalkAttendee.updateMany({
      where: { toolBoxTalkId: id, tenantId, deletedAt: null },
      data: { deletedAt: now },
    });

    return { data: true };
  });

  return result;
};

export const addAttendee = async (
  id: string,
  tenantId: string,
  body: AddAttendeeInput,
) => {
  const talk = await prisma.toolBoxTalk.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!talk) {
    return { error: "NOT_FOUND" as const };
  }

  const existing = await prisma.toolBoxTalkAttendee.findFirst({
    where: {
      toolBoxTalkId: id,
      tenantId,
      attendeeName: body.attendeeName,
      deletedAt: null,
    },
  });
  if (existing) {
    return { error: "DUPLICATE" as const };
  }

  const attendee = await prisma.toolBoxTalkAttendee.create({
    data: {
      ...body,
      tenantId,
      toolBoxTalkId: id,
    },
  });

  return { data: attendee };
};

export const bulkAddAttendees = async (
  id: string,
  tenantId: string,
  attendees: AddAttendeeInput[],
) => {
  const talk = await prisma.toolBoxTalk.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!talk) {
    return { error: "NOT_FOUND" as const };
  }

  const created = await prisma.toolBoxTalkAttendee.createMany({
    data: attendees.map((a) => ({
      ...a,
      tenantId,
      toolBoxTalkId: id,
    })),
    skipDuplicates: true,
  });

  return { data: { count: created.count } };
};

export const removeAttendee = async (
  id: string,
  attendeeId: string,
  tenantId: string,
) => {
  const talk = await prisma.toolBoxTalk.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!talk) {
    return { error: "NOT_FOUND" as const };
  }

  const result = await prisma.toolBoxTalkAttendee.updateMany({
    where: { id: attendeeId, toolBoxTalkId: id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: true };
};
