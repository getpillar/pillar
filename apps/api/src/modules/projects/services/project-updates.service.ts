import { prisma } from "@pillar/database";
import { Role } from "@pillar/shared";
import { notifyUsers } from "@/common/integrations/notifications.js";
import {
  buildPaginationMeta,
  findActiveProject,
  normalizePagination,
} from "@/modules/projects/services/projects.util.js";

const allowedRoles = new Set<string>([Role.Owner, Role.Admin, Role.Manager]);

export const getProjectUpdates = async (params: {
  projectId: string;
  tenantId: string;
  audience?: string;
  page?: number;
  limit?: number;
}) => {
  const { projectId, tenantId, audience } = params;

  const project = await findActiveProject(projectId, tenantId);

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const { page, limit, skip } = normalizePagination(
    { page: params.page, limit: params.limit },
    { limit: 20 },
  );

  const where = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(audience ? { audience } : {}),
  };

  const [updates, total] = await Promise.all([
    prisma.projectUpdate.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        author: { select: { id: true, name: true, avatarUrl: true } },
      },
    }),
    prisma.projectUpdate.count({ where }),
  ]);

  return {
    data: {
      items: updates,
      meta: buildPaginationMeta(page, limit, total),
    },
  };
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
    return { error: "FORBIDDEN" as const };
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true, name: true, createdBy: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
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
