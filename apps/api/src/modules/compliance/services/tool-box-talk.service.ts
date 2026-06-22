import { prisma } from "@pillar/database";
import { TOOL_BOX_TALK_TEMPLATES } from "../tool-box-talk-templates.js";

async function getNextTalkNumber(projectId: string): Promise<string> {
  const lastTalk = await prisma.toolBoxTalk.findFirst({
    where: { projectId },
    orderBy: { createdAt: "desc" },
    select: { talkNumber: true },
  });

  if (!lastTalk) return "TBT-001";

  const lastNum = parseInt(lastTalk.talkNumber.replace("TBT-", ""), 10);
  return `TBT-${String(lastNum + 1).padStart(3, "0")}`;
}

export const getTemplates = async () => {
  return { data: TOOL_BOX_TALK_TEMPLATES };
};

export const getProjectTalks = async (
  projectId: string,
  tenantId: string,
  query: Record<string, string>,
) => {
  const { status, topic } = query;

  const where: Record<string, unknown> = {
    projectId,
    tenantId,
    isTemplate: false,
  };
  if (status) where.status = status;
  if (topic) where.topic = topic;

  const talks = await prisma.toolBoxTalk.findMany({
    where,
    include: {
      _count: { select: { attendees: true } },
    },
    orderBy: { scheduledDate: "desc" },
  });

  const enriched = talks.map((talk) => ({
    ...talk,
    attendeeCount: talk._count.attendees,
    _count: undefined,
  }));

  return { data: enriched };
};

export const getTalkById = async (id: string, tenantId: string) => {
  const talk = await prisma.toolBoxTalk.findFirst({
    where: { id, tenantId },
    include: {
      project: { select: { id: true, name: true } },
      attendees: {
        orderBy: { signedInAt: "asc" },
        where: { deletedAt: null },
      },
    },
  });

  if (!talk) {
    return { error: "NOT_FOUND" };
  }

  return { data: { ...talk, attendeeCount: talk.attendees.length } };
};

export const createTalk = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  scheduledDate: string;
  title: string;
  topic: string;
  content: string;
  [key: string]: unknown;
}) => {
  const { tenantId, userId, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: params.projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const talkNumber = await getNextTalkNumber(params.projectId);

  const talk = await prisma.toolBoxTalk.create({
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
    return { error: "TEMPLATE_NOT_FOUND" };
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });
  if (!project) {
    return { error: "PROJECT_NOT_FOUND" };
  }

  const talkNumber = await getNextTalkNumber(projectId);

  const talk = await prisma.toolBoxTalk.create({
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

  return { data: talk };
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const updateTalk = async (id: string, tenantId: string, body: any) => {
  const updateData: Record<string, unknown> = { ...body };
  if (body.scheduledDate)
    updateData.scheduledDate = new Date(body.scheduledDate);

  const result = await prisma.toolBoxTalk.updateMany({
    where: { id, tenantId },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.toolBoxTalk.findFirst({
    where: { id },
  });
  return { data: updated };
};

export const startTalk = async (id: string, tenantId: string) => {
  const result = await prisma.toolBoxTalk.updateMany({
    where: { id, tenantId, status: "scheduled" },
    data: { status: "in_progress" },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.toolBoxTalk.findFirst({
    where: { id },
  });
  return { data: updated };
};

export const completeTalk = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const result = await prisma.toolBoxTalk.updateMany({
    where: { id, tenantId, status: { in: ["scheduled", "in_progress"] } },
    data: {
      status: "completed",
      conductedAt: new Date(),
      conductedBy: userId,
    },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.toolBoxTalk.findFirst({
    where: { id },
    include: {
      _count: { select: { attendees: true } },
    },
  });
  return {
    data: { ...updated, attendeeCount: updated!._count.attendees },
  };
};

export const deleteTalk = async (id: string, tenantId: string) => {
  const result = await prisma.toolBoxTalk.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const addAttendee = async (
  id: string,
  tenantId: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any,
) => {
  const talk = await prisma.toolBoxTalk.findFirst({
    where: { id, tenantId },
  });
  if (!talk) {
    return { error: "NOT_FOUND" };
  }

  const existing = await prisma.toolBoxTalkAttendee.findFirst({
    where: { toolBoxTalkId: id, attendeeName: body.attendeeName },
  });
  if (existing) {
    return { error: "DUPLICATE" };
  }

  const attendee = await prisma.toolBoxTalkAttendee.create({
    data: {
      ...body,
      toolBoxTalkId: id,
    },
  });

  return { data: attendee };
};

export const bulkAddAttendees = async (
  id: string,
  tenantId: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  attendees: any[],
) => {
  const talk = await prisma.toolBoxTalk.findFirst({
    where: { id, tenantId },
  });
  if (!talk) {
    return { error: "NOT_FOUND" };
  }

  const created = await prisma.toolBoxTalkAttendee.createMany({
    data: attendees.map((a) => ({
      ...a,
      toolBoxTalkId: id,
    })),
    skipDuplicates: true,
  });

  return { data: { count: created.count } };
};

export const removeAttendee = async (id: string, attendeeId: string) => {
  const result = await prisma.toolBoxTalkAttendee.deleteMany({
    where: { id: attendeeId, toolBoxTalkId: id },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
