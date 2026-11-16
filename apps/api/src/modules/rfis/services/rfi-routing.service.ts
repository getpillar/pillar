import { prisma } from "@pillar/database";
import { logger } from "@/common/logger.js";
import { resolveAssignee as resolveAssigneeRule } from "@/modules/rfis/domain/rfi-routing.rules.js";

export const getRoutingRules = async (projectId: string, tenantId: string) => {
  const rules = await prisma.specSectionRoutingRule.findMany({
    where: { projectId, tenantId },
    include: {
      assignee: { select: { id: true, name: true, email: true } },
    },
    orderBy: { specSection: "asc" },
  });

  return { data: rules };
};

export const createRoutingRule = async (params: {
  tenantId: string;
  projectId: string;
  specSection: string;
  assigneeId: string;
  defaultBallInCourt?: string;
}) => {
  const { tenantId, projectId, specSection, assigneeId, defaultBallInCourt } =
    params;

  // Verify that the project exists and belongs to the authenticated tenant
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  // Verify that the assignee exists within the tenant
  const assignee = await prisma.tenantMembership.findFirst({
    where: { userId: assigneeId, tenantId },
    select: { id: true },
  });
  if (!assignee) {
    return { error: "INVALID_ASSIGNEE" as const };
  }

  try {
    const rule = await prisma.specSectionRoutingRule.upsert({
      where: {
        projectId_specSection: {
          projectId,
          specSection,
        },
      },
      update: {
        assigneeId,
        defaultBallInCourt: defaultBallInCourt || "architect",
      },
      create: {
        tenantId,
        projectId,
        specSection,
        assigneeId,
        defaultBallInCourt: defaultBallInCourt || "architect",
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
      },
    });

    return { data: rule };
  } catch (error) {
    logger.error(error, "Error creating routing rule:");
    return { error: "INTERNAL_SERVER_ERROR" as const };
  }
};

export const deleteRoutingRule = async (id: string, tenantId: string) => {
  try {
    const result = await prisma.specSectionRoutingRule.deleteMany({
      where: { id, tenantId },
    });
    if (result.count === 0) {
      return { error: "NOT_FOUND" as const };
    }
    return { data: { success: true } };
  } catch {
    return { error: "NOT_FOUND" as const };
  }
};

export const resolveAssignee = async (
  projectId: string,
  specSection: string,
  tenantId?: string,
) => {
  if (!specSection) return null;

  const rules = await prisma.specSectionRoutingRule.findMany({
    where: {
      projectId,
      ...(tenantId ? { tenantId } : {}),
    },
  });

  return resolveAssigneeRule(specSection, rules);
};
