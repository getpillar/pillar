import { prisma } from "@pillar/database";
import { calculateSubcontractorGenomeRules } from "@/modules/subcontractors/domain/genome.rules.js";

export const getSubcontractorGenome = async (
  subcontractorId: string,
  tenantId: string,
) => {
  const genome = await prisma.subcontractorGenome.findFirst({
    where: { subcontractorId, tenantId },
  });

  if (!genome) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: genome };
};

export const calculateSubcontractorGenome = async (
  tenantId: string,
  subcontractorId: string,
) => {
  const sub = await prisma.subcontractor.findFirst({
    where: { id: subcontractorId, tenantId, deletedAt: null },
  });

  if (!sub) {
    return { error: "NOT_FOUND" as const };
  }

  // 1. On-Time Score (Tasks)
  const tasks = await prisma.task.findMany({
    where: {
      tenantId,
      subcontractorId,
      completedAt: { not: null },
      deletedAt: null,
    },
  });

  // 2. Quality Score (Inspections & Punch List Items)
  const allInspections = await prisma.inspection.findMany({
    where: { tenantId, subcontractorId, deletedAt: null },
  });

  const inspections = allInspections
    .filter((i) => i.result !== null)
    .map((i) => ({ ...i, result: i.result as string }));

  const punchListItems = await prisma.punchListItem.findMany({
    where: { tenantId, subcontractorId, deletedAt: null },
  });

  // 3. Safety Score
  const incidents = await prisma.safetyIncident.findMany({
    where: { tenantId, subcontractorId, deletedAt: null },
  });

  // 4. Compliance Score
  const certs = await prisma.insuranceCertificate.findMany({
    where: { tenantId, subcontractorId, deletedAt: null },
  });

  // 5. Financial Score
  const changeOrders = await prisma.changeOrder.findMany({
    where: { tenantId, subcontractorId, deletedAt: null },
  });

  const result = calculateSubcontractorGenomeRules({
    tasks,
    inspections,
    punchListItemsCount: punchListItems.length,
    incidents,
    certs,
    changeOrdersCount: changeOrders.length,
  });

  // Upsert Genome
  const genome = await prisma.subcontractorGenome.upsert({
    where: { subcontractorId },
    update: {
      overallScore: result.overallScore,
      onTimeScore: result.onTimeScore,
      qualityScore: result.qualityScore,
      safetyScore: result.safetyScore,
      complianceScore: result.complianceScore,
      financialScore: result.financialScore,
      totalProjects: 0, // Could calculate this via distinct projectIds
      totalTasks: result.totalTasks,
      lastCalculatedAt: new Date(),
    },
    create: {
      tenantId,
      subcontractorId,
      overallScore: result.overallScore,
      onTimeScore: result.onTimeScore,
      qualityScore: result.qualityScore,
      safetyScore: result.safetyScore,
      complianceScore: result.complianceScore,
      financialScore: result.financialScore,
      totalProjects: 0,
      totalTasks: result.totalTasks,
    },
  });

  // Sync to Subcontractor model for easy sorting/filtering
  await prisma.subcontractor.update({
    where: { id: subcontractorId },
    data: {
      rating: result.rating, // 0-100 scale to 0.0-5.0 scale
      onTimePercent: result.onTimeScore,
    },
  });

  return { data: genome };
};
