import { prisma, runInTransaction } from "@pillar/database";
import { generateSequence } from "@/common/utils/sequence.util.js";

export const getInspections = async (
  projectId: string,
  tenantId: string,
  params: { status?: string; type?: string },
) => {
  const { status, type } = params;

  const inspections = await prisma.inspection.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      ...(status && { status }),
      ...(type && { inspectionType: type }),
    },
    include: {
      inspector: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
    orderBy: [{ scheduledDate: "desc" }],
    take: 50,
  });

  return { data: inspections };
};

export const getInspectionById = async (id: string, tenantId: string) => {
  const inspection = await prisma.inspection.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      project: { select: { id: true, name: true } },
      inspector: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  if (!inspection) {
    return { error: "NOT_FOUND" };
  }

  return { data: inspection };
};

export const createInspection = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  scheduledDate: string;
  title: string;
  inspectionType: string;
  [key: string]: unknown;
}) => {
  const { tenantId, userId, scheduledDate: scheduledDateStr, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const inspection = await runInTransaction(async (tx) => {
    const inspectionNumber = await generateSequence(
      tx,
      body.projectId,
      "INSPECTION",
      "INS",
      3,
    );

    return tx.inspection.create({
      data: {
        ...body,
        tenantId,
        inspectionNumber,
        title: params.title,
        inspectionType: params.inspectionType,
        scheduledDate: new Date(scheduledDateStr),
        createdBy: userId,
      },
      include: {
        inspector: { select: { id: true, name: true } },
        creator: { select: { id: true, name: true } },
      },
    });
  });

  return { data: inspection };
};

export const updateInspection = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = { ...data };
  if (data.scheduledDate) {
    updateData.scheduledDate = new Date(data.scheduledDate as string);
  }

  const result = await prisma.inspection.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.inspection.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      inspector: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const completeInspection = async (
  id: string,
  tenantId: string,
  data: {
    result: "pass" | "fail" | "conditional_pass";
    findings?: string;
    deficiencies?: string;
    correctiveActions?: string;
    costImpact?: boolean;
    scheduleImpact?: boolean;
    estimatedCost?: number;
    delayDays?: number;
    photoUrls?: string[];
    requirePhotoEvidence?: boolean;
  },
) => {
  const existing = await prisma.inspection.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  // Enforce Photo Evidence Requirement if specified
  const effectivePhotoUrls = data.photoUrls || existing.photoUrls || [];
  if (
    data.requirePhotoEvidence &&
    ["pass", "conditional_pass"].includes(data.result) &&
    effectivePhotoUrls.length === 0
  ) {
    return {
      error: "PHOTOS_REQUIRED",
      message: "At least one photo evidence is required for passing inspection",
    };
  }

  const status =
    data.result === "fail"
      ? "failed"
      : data.result === "conditional_pass"
        ? "needs_reinspection"
        : "passed";

  const result = await prisma.inspection.updateMany({
    where: {
      id,
      tenantId,
      status: { in: ["scheduled", "in_progress", "needs_reinspection"] },
    },
    data: {
      status,
      result: data.result,
      completedDate: new Date(),
      findings: data.findings,
      deficiencies: data.deficiencies,
      correctiveActions: data.correctiveActions,
      costImpact: data.costImpact ?? false,
      scheduleImpact: data.scheduleImpact ?? false,
      estimatedCost: data.estimatedCost,
      delayDays: data.delayDays,
      photoUrls: effectivePhotoUrls,
    },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  // If inspection failed or passed conditionally, auto-generate a Punch List deficiency item
  if (data.result === "fail" || data.result === "conditional_pass") {
    await runInTransaction(async (tx) => {
      const itemNumber = await generateSequence(
        tx,
        existing.projectId,
        "PUNCH_LIST",
        "PL",
        3,
      );

      await tx.punchListItem.create({
        data: {
          tenantId,
          projectId: existing.projectId,
          itemNumber,
          title: `Deficiency from ${existing.title} (${existing.inspectionNumber})`,
          description:
            data.deficiencies ||
            data.findings ||
            "Inspection failed acceptance criteria.",
          category: existing.inspectionType || "general",
          priority: data.result === "fail" ? "high" : "medium",
          status: "open",
          location: existing.location,
          drawingRef: existing.drawingRef,
          subcontractorId: existing.subcontractorId,
          createdBy: existing.createdBy,
        },
      });
    });
  }

  const updated = await prisma.inspection.findFirst({
    where: { id, tenantId },
    include: {
      project: { select: { id: true, name: true } },
      inspector: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const requestReinspection = async (
  id: string,
  tenantId: string,
  _userId: string,
  data: { scheduledDate: string; notes?: string },
) => {
  const existing = await prisma.inspection.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  if (!["failed", "needs_reinspection"].includes(existing.status)) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.inspection.update({
    where: { id, tenantId },
    data: {
      status: "scheduled",
      scheduledDate: new Date(data.scheduledDate),
      result: null,
      findings: data.notes
        ? `[Re-inspection Note]: ${data.notes}`
        : existing.findings,
    },
    include: {
      inspector: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const getProjectCOReadiness = async (
  projectId: string,
  tenantId: string,
) => {
  const [permits, inspections, punchItems, finalInspection] = await Promise.all(
    [
      prisma.permit.findMany({
        where: { projectId, tenantId, deletedAt: null },
        take: 500,
      }),
      prisma.inspection.findMany({
        where: { projectId, tenantId, deletedAt: null },
        take: 500,
      }),
      prisma.punchListItem.findMany({
        where: { projectId, tenantId, deletedAt: null },
        take: 500,
      }),
      prisma.inspection.findFirst({
        where: {
          projectId,
          tenantId,
          inspectionType: "final",
          deletedAt: null,
        },
      }),
    ],
  );

  // 1. Permits score
  const totalPermits = permits.length;
  const approvedPermits = permits.filter((p) => p.status === "approved").length;
  const permitsScore =
    totalPermits > 0 ? (approvedPermits / totalPermits) * 100 : 100;

  // 2. Inspections score
  const totalInspections = inspections.length;
  const passedInspections = inspections.filter(
    (i) => i.status === "passed",
  ).length;
  const inspectionsScore =
    totalInspections > 0 ? (passedInspections / totalInspections) * 100 : 100;

  // 3. Punch List score
  const totalPunchItems = punchItems.length;
  const closedPunchItems = punchItems.filter((p) =>
    ["resolved", "verified"].includes(p.status),
  ).length;
  const punchListScore =
    totalPunchItems > 0 ? (closedPunchItems / totalPunchItems) * 100 : 100;

  // 4. Final Inspection score
  const finalScore =
    finalInspection && finalInspection.status === "passed" ? 100 : 0;

  // Overall Weighted Score: 30% Permits + 40% Inspections + 20% Punch List + 10% Final Inspection
  const coReadinessScore = Math.round(
    permitsScore * 0.3 +
      inspectionsScore * 0.4 +
      punchListScore * 0.2 +
      finalScore * 0.1,
  );

  const blockers: string[] = [];
  if (approvedPermits < totalPermits) {
    blockers.push(
      `${totalPermits - approvedPermits} permit(s) pending approval.`,
    );
  }
  if (passedInspections < totalInspections) {
    blockers.push(
      `${totalInspections - passedInspections} inspection(s) not passed.`,
    );
  }
  if (closedPunchItems < totalPunchItems) {
    blockers.push(
      `${totalPunchItems - closedPunchItems} open punch list deficiency item(s).`,
    );
  }
  if (!finalInspection || finalInspection.status !== "passed") {
    blockers.push("Final inspection has not passed.");
  }

  return {
    data: {
      score: coReadinessScore,
      breakdown: {
        permits: {
          total: totalPermits,
          approved: approvedPermits,
          score: Math.round(permitsScore),
        },
        inspections: {
          total: totalInspections,
          passed: passedInspections,
          score: Math.round(inspectionsScore),
        },
        punchList: {
          total: totalPunchItems,
          closed: closedPunchItems,
          score: Math.round(punchListScore),
        },
        finalInspectionPassed: finalInspection?.status === "passed",
      },
      blockers,
    },
  };
};

export const deleteInspection = async (id: string, tenantId: string) => {
  const result = await prisma.inspection.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const STANDARD_INSPECTION_TEMPLATES = [
  {
    id: "tpl-foundation-rebar",
    inspectionType: "foundation",
    title: "Foundation & Rebar Pre-Pour Inspection",
    description:
      "Verify grade, formwork integrity, rebar clearance, anchor bolts, and moisture barrier.",
    specSection: "03 30 00 - Cast-in-Place Concrete",
    items: [
      "Subgrade compaction and vapor barrier placement",
      "Formwork dimensioning and tie placement",
      "Rebar size, spacing, lap splices, and clearance chairs",
      "Anchor bolt layout and embedment depth",
    ],
  },
  {
    id: "tpl-electrical-rough",
    inspectionType: "electrical",
    title: "Electrical Rough-In Inspection",
    description:
      "Inspect conduit runs, junction box depth, grounding electrode system, and wire gauges.",
    specSection: "26 05 00 - Common Work Results for Electrical",
    items: [
      "Conduit support spacing and box secures",
      "Conductor gauge sizing per breaker rating",
      "Grounding electrode conductor connection",
      "Panelboard clearance requirements",
    ],
  },
  {
    id: "tpl-plumbing-pressure",
    inspectionType: "plumbing",
    title: "Plumbing Hydrostatic Pressure Test",
    description:
      "Verify DWV stack pressure test and domestic water supply pressure holding for 4 hours.",
    specSection: "22 10 00 - Plumbing Piping",
    items: [
      "Water supply piping pressurized to 100 PSI for 4 hours",
      "DWV stack filled with 10ft head water column",
      "No visible leaks at fitting joints",
      "Backflow preventer installation and certification",
    ],
  },
  {
    id: "tpl-fire-alarm",
    inspectionType: "fire_safety",
    title: "Fire Safety & Alarm System Walkthrough",
    description:
      "Test smoke detectors, pull stations, sprinkler head clearances, and annunciator panel.",
    specSection: "28 31 00 - Fire Detection and Alarm",
    items: [
      "Smoke and heat detector spacing compliance",
      "Sprinkler head minimum 18-inch clearance",
      "Emergency exit light battery backup functionality",
      "Annunciator panel zone signal transmission test",
    ],
  },
  {
    id: "tpl-hvac-duct",
    inspectionType: "hvac",
    title: "HVAC Duct Sealing & Air Balance Inspection",
    description:
      "Check duct sealing, damper operation, condensate line slope, and filter rack access.",
    specSection: "23 00 00 - Heating, Ventilating, and Air Conditioning",
    items: [
      "Ductwork joints sealed with mastic or UL 181 tape",
      "Fire/smoke damper access door clearance",
      "Condensate drain line trap and minimum 1/8 in/ft slope",
      "Fresh air intake hood screening",
    ],
  },
  {
    id: "tpl-final-co-walkthrough",
    inspectionType: "final",
    title: "Final Certificate of Occupancy Walkthrough",
    description:
      "Comprehensive multi-discipline inspection prior to municipal CO sign-off.",
    specSection: "01 77 00 - Closeout Procedures",
    items: [
      "Means of egress unobstructed and illuminated",
      "ADA accessibility compliance for entrances and restrooms",
      "All life safety systems active and certified",
      "Post-construction site clean and hazard removal",
    ],
  },
];

export const getInspectionTemplates = async () => {
  return { data: STANDARD_INSPECTION_TEMPLATES };
};

export const createInspectionFromTemplate = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  templateId: string;
  scheduledDate: string;
  location?: string;
  inspectorName?: string;
  inspectorCompany?: string;
}) => {
  const tpl = STANDARD_INSPECTION_TEMPLATES.find(
    (t) => t.id === params.templateId,
  );
  if (!tpl) {
    return { error: "TEMPLATE_NOT_FOUND" };
  }

  return createInspection({
    tenantId: params.tenantId,
    userId: params.userId,
    projectId: params.projectId,
    title: tpl.title,
    inspectionType: tpl.inspectionType,
    description:
      `${tpl.description}\n\nChecklist Items:\n` +
      tpl.items.map((i) => `- [ ] ${i}`).join("\n"),
    specSection: tpl.specSection,
    scheduledDate: params.scheduledDate,
    location: params.location,
    inspectorName: params.inspectorName,
    inspectorCompany: params.inspectorCompany,
  });
};

export const getThirdPartyInspectorSummary = async (
  projectId: string,
  tenantId: string,
) => {
  const externalInspections = await prisma.inspection.findMany({
    where: {
      projectId,
      tenantId,
      inspectorName: { not: null },
      deletedAt: null,
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  const inspectorMap = new Map<
    string,
    {
      inspectorName: string;
      inspectorCompany: string;
      totalInspections: number;
      passCount: number;
      failCount: number;
      passRate: number;
      openDeficiencies: number;
    }
  >();

  for (const ins of externalInspections) {
    const key = `${ins.inspectorName}_${ins.inspectorCompany || "Independent"}`;
    let item = inspectorMap.get(key);
    if (!item) {
      item = {
        inspectorName: ins.inspectorName || "External Inspector",
        inspectorCompany: ins.inspectorCompany || "Independent / Municipal",
        totalInspections: 0,
        passCount: 0,
        failCount: 0,
        passRate: 0,
        openDeficiencies: 0,
      };
      inspectorMap.set(key, item);
    }

    item.totalInspections += 1;
    if (ins.status === "passed") item.passCount += 1;
    if (["failed", "needs_reinspection"].includes(ins.status)) {
      item.failCount += 1;
      item.openDeficiencies += 1;
    }
  }

  for (const item of inspectorMap.values()) {
    item.passRate =
      item.totalInspections > 0
        ? Math.round((item.passCount / item.totalInspections) * 100)
        : 100;
  }

  return { data: Array.from(inspectorMap.values()) };
};
