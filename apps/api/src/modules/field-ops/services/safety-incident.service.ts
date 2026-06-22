import { prisma } from "@pillar/database";

export const getSafetyIncidents = async (
  tenantId: string,
  params: { status?: string; severity?: string; type?: string },
) => {
  const { status, severity, type } = params;

  const incidents = await prisma.safetyIncident.findMany({
    where: {
      tenantId,
      ...(status && { status }),
      ...(severity && { severity }),
      ...(type && { incidentType: type }),
    },
    include: {
      project: { select: { id: true, name: true } },
      reporter: { select: { id: true, name: true } },
    },
    orderBy: [{ incidentDate: "desc" }],
    take: 100,
  });

  return { data: incidents };
};

export const getSafetyIncidentsByProject = async (
  projectId: string,
  tenantId: string,
  params: { status?: string; severity?: string },
) => {
  const { status, severity } = params;

  const incidents = await prisma.safetyIncident.findMany({
    where: {
      projectId,
      tenantId,
      ...(status && { status }),
      ...(severity && { severity }),
    },
    include: {
      reporter: { select: { id: true, name: true } },
    },
    orderBy: [{ incidentDate: "desc" }],
  });

  return { data: incidents };
};

export const getSafetyIncidentById = async (id: string, tenantId: string) => {
  const incident = await prisma.safetyIncident.findFirst({
    where: { id, tenantId },
    include: {
      project: { select: { id: true, name: true } },
      reporter: { select: { id: true, name: true } },
    },
  });

  if (!incident) {
    return { error: "NOT_FOUND" };
  }

  return { data: incident };
};

export const createSafetyIncident = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  incidentDate: string;
  title: string;
  incidentType: string;
  [key: string]: unknown;
}) => {
  const { tenantId, userId, incidentDate: incidentDateStr, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const counter = await prisma.projectIncidentCounter.upsert({
    where: { projectId: body.projectId },
    update: { seq: { increment: 1 } },
    create: { projectId: body.projectId, seq: 1 },
  });
  const incidentNumber = `SI-${String(counter.seq).padStart(3, "0")}`;

  const incident = await prisma.safetyIncident.create({
    data: {
      ...body,
      tenantId,
      incidentNumber,
      title: params.title,
      description: String(params.description || ""),
      incidentType: params.incidentType,
      incidentDate: new Date(incidentDateStr),
      reportedBy: userId,
    },
    include: {
      project: { select: { id: true, name: true } },
      reporter: { select: { id: true, name: true } },
    },
  });

  return { data: incident };
};

export const updateSafetyIncident = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = { ...data };
  if (data.incidentDate) {
    updateData.incidentDate = new Date(data.incidentDate as string);
  }

  const result = await prisma.safetyIncident.updateMany({
    where: { id, tenantId },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.safetyIncident.findFirst({
    where: { id },
    include: {
      project: { select: { id: true, name: true } },
      reporter: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const investigateSafetyIncident = async (
  id: string,
  tenantId: string,
) => {
  const result = await prisma.safetyIncident.updateMany({
    where: {
      id,
      tenantId,
      status: "reported",
    },
    data: {
      status: "investigating",
      investigatedAt: new Date(),
    },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.safetyIncident.findFirst({
    where: { id },
    include: {
      project: { select: { id: true, name: true } },
      reporter: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const resolveSafetyIncident = async (
  id: string,
  tenantId: string,
  data: {
    rootCause: string;
    correctiveAction: string;
    preventiveAction?: string;
  },
) => {
  const result = await prisma.safetyIncident.updateMany({
    where: {
      id,
      tenantId,
      status: { in: ["reported", "investigating"] },
    },
    data: {
      status: "resolved",
      rootCause: data.rootCause,
      correctiveAction: data.correctiveAction,
      preventiveAction: data.preventiveAction,
      resolvedAt: new Date(),
    },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.safetyIncident.findFirst({
    where: { id },
    include: {
      project: { select: { id: true, name: true } },
      reporter: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const deleteSafetyIncident = async (id: string, tenantId: string) => {
  const result = await prisma.safetyIncident.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
