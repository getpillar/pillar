import { prisma } from "@pillar/database";
import { notifyUsers } from "../../../common/integrations/notifications.js";

const allowedRoles = new Set(["owner", "admin", "manager"]);

export const getProjectUpdates = async (params: {
  projectId: string;
  tenantId: string;
  audience?: string;
  limit?: number;
}) => {
  const { projectId, tenantId, audience, limit = 50 } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const updates = await prisma.projectUpdate.findMany({
    where: {
      projectId,
      tenantId,
      ...(audience ? { audience } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      author: { select: { id: true, name: true, avatarUrl: true } },
    },
  });

  return { data: updates };
};

export const createProjectUpdate = async (params: {
  projectId: string;
  tenantId: string;
  userId: string;
  title: string;
  body: string;
  audience?: string;
}) => {
  const {
    projectId,
    tenantId,
    userId,
    title,
    body,
    audience = "internal",
  } = params;

  const membership = await prisma.tenantMembership.findFirst({
    where: { tenantId, userId },
    select: { role: true },
  });

  if (!membership || !allowedRoles.has(membership.role)) {
    return { error: "FORBIDDEN" };
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
    select: { id: true, name: true, createdBy: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const update = await prisma.projectUpdate.create({
    data: {
      tenantId,
      projectId,
      title,
      body,
      audience,
      createdBy: userId,
    },
    include: {
      author: { select: { id: true, name: true, avatarUrl: true } },
    },
  });

  const members = await prisma.tenantMembership.findMany({
    where: { tenantId, role: { in: Array.from(allowedRoles) } },
    select: { userId: true },
  });

  const recipientUserIds = new Set(
    members.map((m) => m.userId).filter((uid) => uid !== userId),
  );

  if (project.createdBy && project.createdBy !== userId) {
    recipientUserIds.add(project.createdBy);
  }

  if (recipientUserIds.size > 0) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: Array.from(recipientUserIds),
      type: "project_update",
      title: `Project update: ${project.name}`,
      message: title,
      link: `/projects/${projectId}`,
      preferenceKey: "notifyProjectUpdates",
    });
  }

  return { data: update };
};
