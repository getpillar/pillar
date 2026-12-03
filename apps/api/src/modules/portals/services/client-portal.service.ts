import { prisma, tenantContext, withSystemRlsBypass } from "@pillar/database";
import crypto from "node:crypto";
import { serverConfig } from "@pillar/config";
import { hashToken } from "@/common/utils/token.util.js";
import { storageService } from "@/common/services/storage.service.js";

async function runInProjectTenantContext<T>(
  tenantId: string | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  if (!tenantId) {
    return fn();
  }
  return tenantContext.run({ tenantId }, fn);
}

const isValidTokenFormat = (token: string): boolean => {
  return typeof token === "string" && /^[a-f0-9]{64}$/i.test(token.trim());
};

export const enableClientAccess = async (
  projectId: string,
  tenantId: string,
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const accessToken = crypto.randomBytes(32).toString("hex");

  const result = await prisma.project.updateMany({
    where: { id: projectId, tenantId },
    data: {
      clientAccessEnabled: true,
      clientAccessToken: hashToken(accessToken),
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  const portalUrl = `${serverConfig.frontendUrl}/client/${accessToken}`;

  return {
    data: {
      clientAccessEnabled: true,
      clientAccessToken: accessToken,
      accessToken,
      portalUrl,
    },
  };
};

export const disableClientAccess = async (
  projectId: string,
  tenantId: string,
) => {
  await prisma.project.updateMany({
    where: { id: projectId, tenantId },
    data: { clientAccessEnabled: false, clientAccessToken: null },
  });

  return { data: true };
};

export const regenerateAccessToken = async (
  projectId: string,
  tenantId: string,
) => {
  const newToken = crypto.randomBytes(32).toString("hex");

  const result = await prisma.project.updateMany({
    where: { id: projectId, tenantId, clientAccessEnabled: true },
    data: { clientAccessToken: hashToken(newToken) },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  const portalUrl = `${serverConfig.frontendUrl}/client/${newToken}`;

  return {
    data: {
      clientAccessEnabled: true,
      clientAccessToken: newToken,
      accessToken: newToken,
      portalUrl,
    },
  };
};

export const getProjectOverview = async (token: string) => {
  if (!isValidTokenFormat(token)) {
    return { error: "INVALID_TOKEN" as const };
  }

  const project = await withSystemRlsBypass(() =>
    prisma.project.findFirst({
      where: { clientAccessToken: hashToken(token), clientAccessEnabled: true },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        city: true,
        state: true,
        startDate: true,
        estimatedEnd: true,
        coverImage: true,
        tenant: { select: { name: true, logoUrl: true } },
        tasks: {
          select: { id: true, status: true },
          where: { deletedAt: null },
        },
      },
    }),
  );

  if (!project) {
    return { error: "INVALID_TOKEN" as const };
  }

  const tasks = project.tasks || [];
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === "completed").length;
  const metrics = {
    totalTasks,
    completedTasks,
    progressPercentage:
      totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
  };

  return {
    data: {
      ...project,
      project,
      metrics,
    },
  };
};

export const getProjectProgress = async (token: string) => {
  if (!isValidTokenFormat(token)) {
    return { error: "INVALID_TOKEN" as const };
  }

  const project = await withSystemRlsBypass(() =>
    prisma.project.findFirst({
      where: { clientAccessToken: hashToken(token), clientAccessEnabled: true },
      include: {
        tasks: {
          select: {
            id: true,
            title: true,
            status: true,
            progressPercent: true,
            dueDate: true,
          },
          where: { deletedAt: null },
        },
      },
    }),
  );

  if (!project) {
    return { error: "INVALID_TOKEN" as const };
  }

  const tasks = project.tasks;
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === "completed").length;
  const overallProgress =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const statusBreakdown = {
    pending: tasks.filter((t) => t.status === "pending").length,
    in_progress: tasks.filter((t) => t.status === "in_progress").length,
    completed: completedTasks,
  };

  const milestones = tasks
    .filter((t) => t.dueDate)
    .map((t) => ({
      title: t.title,
      dueDate: t.dueDate,
      status: t.status,
      progress: t.progressPercent,
    }))
    .sort(
      (a, b) => new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime(),
    );

  return {
    data: {
      overallProgress,
      totalTasks,
      completedTasks,
      statusBreakdown,
      milestones,
    },
  };
};

export const getProjectPhotos = async (
  token: string,
  category?: string,
  limit: number = 20,
) => {
  if (!isValidTokenFormat(token)) {
    return { error: "INVALID_TOKEN" as const };
  }

  const safeLimit = Math.min(
    Number.isNaN(limit) || limit <= 0 ? 20 : limit,
    100,
  );

  const project = await withSystemRlsBypass(() =>
    prisma.project.findFirst({
      where: { clientAccessToken: hashToken(token), clientAccessEnabled: true },
      select: { id: true, tenantId: true },
    }),
  );

  if (!project) {
    return { error: "INVALID_TOKEN" as const };
  }

  const ALLOWED_CATEGORIES = ["progress", "completion"];
  const safeCategory =
    category && ALLOWED_CATEGORIES.includes(category) ? category : undefined;

  const photos = await runInProjectTenantContext(project.tenantId, () =>
    prisma.photo.findMany({
      where: {
        projectId: project.id,
        category: safeCategory ?? { in: ALLOWED_CATEGORIES },
      },
      select: {
        id: true,
        url: true,
        thumbnailUrl: true,
        caption: true,
        category: true,
        takenAt: true,
      },
      orderBy: { takenAt: "desc" },
      take: safeLimit,
    }),
  );

  const resolvePortalMediaUrl = async (
    rawUrl: string | null,
  ): Promise<string | null> => {
    if (!rawUrl) {
      return rawUrl;
    }
    if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
      return rawUrl;
    }
    const localPrefix = "/api/v1/storage/local/";
    let storageKey: string | null = null;
    if (rawUrl.startsWith(localPrefix)) {
      storageKey = rawUrl.slice(localPrefix.length).split("?")[0] ?? null;
    } else if (!rawUrl.startsWith("/")) {
      storageKey = rawUrl;
    }
    if (!storageKey) {
      return rawUrl;
    }
    return storageService.getPortalDownloadUrl({
      relativePath: storageKey,
      portalType: "client",
      portalSubject: project.id,
      expiresInSeconds: 900,
    });
  };

  const scopedPhotos = await Promise.all(
    photos.map(async (photo) => ({
      ...photo,
      url: (await resolvePortalMediaUrl(photo.url)) ?? photo.url,
      thumbnailUrl: await resolvePortalMediaUrl(photo.thumbnailUrl),
    })),
  );

  return { data: scopedPhotos };
};

export const getProjectTimeline = async (token: string) => {
  if (!isValidTokenFormat(token)) {
    return { error: "INVALID_TOKEN" as const };
  }

  const project = await withSystemRlsBypass(() =>
    prisma.project.findFirst({
      where: { clientAccessToken: hashToken(token), clientAccessEnabled: true },
      select: { id: true, tenantId: true },
    }),
  );

  if (!project) {
    return { error: "INVALID_TOKEN" as const };
  }

  const tasks = await runInProjectTenantContext(project.tenantId, () =>
    prisma.task.findMany({
      where: { projectId: project.id, parentId: null },
      select: {
        id: true,
        title: true,
        status: true,
        startDate: true,
        dueDate: true,
        progressPercent: true,
        color: true,
      },
      orderBy: { startDate: "asc" },
      take: 50,
    }),
  );

  return { data: tasks };
};

export const getProjectUpdates = async (token: string, limit: number = 20) => {
  if (!isValidTokenFormat(token)) {
    return { error: "INVALID_TOKEN" as const };
  }

  const project = await withSystemRlsBypass(() =>
    prisma.project.findFirst({
      where: { clientAccessToken: hashToken(token), clientAccessEnabled: true },
      select: { id: true, tenantId: true },
    }),
  );

  if (!project) {
    return { error: "INVALID_TOKEN" as const };
  }

  const parsedLimit = Math.min(Math.max(limit, 1), 50);

  const updates = await runInProjectTenantContext(project.tenantId, () =>
    prisma.projectUpdate.findMany({
      where: {
        projectId: project.id,
        tenantId: project.tenantId,
        audience: "client",
      },
      orderBy: { createdAt: "desc" },
      take: parsedLimit,
      select: {
        id: true,
        title: true,
        body: true,
        createdAt: true,
        author: { select: { name: true } },
      },
    }),
  );

  return { data: updates };
};

export const getProjectBudget = async (token: string) => {
  if (!isValidTokenFormat(token)) {
    return { error: "INVALID_TOKEN" as const };
  }

  const project = await withSystemRlsBypass(() =>
    prisma.project.findFirst({
      where: { clientAccessToken: hashToken(token), clientAccessEnabled: true },
      select: { id: true, tenantId: true, budget: true, currency: true },
    }),
  );

  if (!project) {
    return { error: "INVALID_TOKEN" as const };
  }

  const budgetItems = await runInProjectTenantContext(project.tenantId, () =>
    prisma.budgetItem.findMany({
      where: { projectId: project.id },
      select: { estimatedCost: true, actualCost: true, category: true },
    }),
  );

  const totalBudget =
    project.budget != null
      ? Number(project.budget)
      : budgetItems.reduce((sum, i) => sum + Number(i.estimatedCost), 0);
  const totalSpent = budgetItems.reduce(
    (sum, i) => sum + Number(i.actualCost),
    0,
  );
  const percentSpent =
    totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;

  return {
    data: {
      totalBudget,
      percentSpent,
      isOnBudget: totalSpent <= totalBudget,
      currency: project.currency,
    },
  };
};
