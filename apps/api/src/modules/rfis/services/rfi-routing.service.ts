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
    return { error: "INTERNAL_SERVER_ERROR" };
  }
};

export const deleteRoutingRule = async (id: string, tenantId: string) => {
  try {
    await prisma.specSectionRoutingRule.delete({
      where: { id, tenantId },
    });
    return { data: { success: true } };
  } catch {
    return { error: "NOT_FOUND" };
  }
};

export const resolveAssignee = async (
  projectId: string,
  specSection: string,
) => {
  if (!specSection) return null;

  const rules = await prisma.specSectionRoutingRule.findMany({
    where: { projectId },
  });

  return resolveAssigneeRule(specSection, rules);
};
