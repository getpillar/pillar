import { prisma } from "@pillar/database";

export const calculateSubcontractorGenome = async (
  tenantId: string,
  subcontractorId: string
) => {
  // 1. On-Time Score (Tasks)
  const tasks = await prisma.task.findMany({
    where: { tenantId, subcontractorId, completedAt: { not: null } },
  });

  let onTimeScore = 100;
  if (tasks.length > 0) {
    const onTimeTasks = tasks.filter(
      (t) => t.dueDate && t.completedAt && t.completedAt <= t.dueDate
    );
    onTimeScore = (onTimeTasks.length / tasks.length) * 100;
  }

  // 2. Quality Score (Inspections & Punch List Items)
  const inspections = await prisma.inspection.findMany({
    where: { tenantId, subcontractorId },
  });
  
  let qualityScore = 100;
  if (inspections.length > 0) {
    const passed = inspections.filter((i) => i.result === "pass");
    qualityScore = (passed.length / inspections.length) * 100;
  }

  // Deduct for punch list items
  const punchListItems = await prisma.punchListItem.findMany({
    where: { tenantId, subcontractorId },
  });
  qualityScore = Math.max(0, qualityScore - punchListItems.length * 2);

  // 3. Safety Score
  const incidents = await prisma.safetyIncident.findMany({
    where: { tenantId, subcontractorId },
  });
  
  let safetyScore = 100;
  for (const incident of incidents) {
    if (incident.severity === "low") safetyScore -= 5;
    else if (incident.severity === "medium") safetyScore -= 15;
    else if (incident.severity === "high") safetyScore -= 30;
    else if (incident.severity === "critical") safetyScore -= 50;
  }
  safetyScore = Math.max(0, safetyScore);

  // 4. Compliance Score
  const certs = await prisma.insuranceCertificate.findMany({
    where: { tenantId, subcontractorId },
  });
  
  let complianceScore = 100;
  if (certs.length > 0) {
    const activeCerts = certs.filter(
      (c) => c.status === "active" && c.expirationDate >= new Date()
    );
    complianceScore = (activeCerts.length / certs.length) * 100;
  } else {
    // If no certificates, penalize
    complianceScore = 0;
  }

  // 5. Financial Score
  const changeOrders = await prisma.changeOrder.findMany({
    where: { tenantId, subcontractorId },
  });
  
  // Base 100, penalize for change orders (volume/value)
  let financialScore = 100;
  financialScore -= changeOrders.length * 5; // -5 points per change order
  financialScore = Math.max(0, financialScore);

  // Overall Score (Equal Weighting)
  const overallScore =
    (onTimeScore + qualityScore + safetyScore + complianceScore + financialScore) / 5;

  // Upsert Genome
  const genome = await prisma.subcontractorGenome.upsert({
    where: { subcontractorId },
    update: {
      overallScore,
      onTimeScore,
      qualityScore,
      safetyScore,
      complianceScore,
      financialScore,
      totalProjects: 0, // Could calculate this via distinct projectIds
      totalTasks: tasks.length,
      lastCalculatedAt: new Date(),
    },
    create: {
      tenantId,
      subcontractorId,
      overallScore,
      onTimeScore,
      qualityScore,
      safetyScore,
      complianceScore,
      financialScore,
      totalProjects: 0,
      totalTasks: tasks.length,
    },
  });

  // Sync to Subcontractor model for easy sorting/filtering
  await prisma.subcontractor.update({
    where: { id: subcontractorId },
    data: {
      rating: overallScore / 20, // 0-100 scale to 0.0-5.0 scale
      onTimePercent: onTimeScore,
    },
  });

  return genome;
};
