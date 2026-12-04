import { prisma, runInTransaction } from "@pillar/database";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { notifyUsers } from "@/common/integrations/notifications.js";
import {
  resolveRestrictedProjectIds,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";

export const getSafetyIncidents = async (
  tenantId: string,
  params: { status?: string; severity?: string; type?: string },
  accessScope?: ProjectAccessScope,
) => {
  const { status, severity, type } = params;
  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );

  const incidents = await prisma.safetyIncident.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...(allowedProjectIds !== undefined && {
        projectId: { in: allowedProjectIds },
      }),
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
  params: { status?: string; severity?: string; type?: string },
) => {
  const { status, severity, type } = params;

  const incidents = await prisma.safetyIncident.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      ...(status && { status }),
      ...(severity && { severity }),
      ...(type && { incidentType: type }),
    },
    include: {
      reporter: { select: { id: true, name: true } },
    },
    orderBy: [{ incidentDate: "desc" }],
    take: 50,
  });

  return { data: incidents };
};

export const getSafetyIncidentById = async (id: string, tenantId: string) => {
  const incident = await prisma.safetyIncident.findFirst({
    where: { id, tenantId, deletedAt: null },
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
  severity?: string;
  [key: string]: unknown;
}) => {
  const { tenantId, userId, incidentDate: incidentDateStr, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId, deletedAt: null },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const incident = await runInTransaction(async (tx) => {
    const incidentNumber = await generateSequence(
      tx,
      body.projectId,
      "SAFETY_INCIDENT",
      "SI",
      3,
    );

    return tx.safetyIncident.create({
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
  });

  // Notify tenant admins/owners if severity is high/critical
  const isHighSeverity = ["high", "critical"].includes(
    String(incident.severity).toLowerCase(),
  );
  if (isHighSeverity) {
    const tenantMemberships = await prisma.tenantMembership.findMany({
      where: { tenantId, role: { in: ["owner", "admin"] } },
      select: { userId: true },
    });
    const adminUserIds = tenantMemberships.map((m) => m.userId);

    if (adminUserIds.length > 0) {
      await notifyUsers(prisma, {
        tenantId,
        actorId: userId,
        userIds: adminUserIds,
        type: "safety_incident_high_severity",
        title: `CRITICAL Safety Incident Reported: ${incident.title}`,
        message: `A ${String(incident.severity).toUpperCase()} safety incident ("${incident.title}") was logged on project "${project.name}".`,
        link: `/projects/${incident.projectId}/safety`,
        priority: "urgent",
        preferenceKey: "notifySafetyIncident",
      });
    }
  }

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
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.safetyIncident.findFirst({
    where: { id, tenantId, deletedAt: null },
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
      deletedAt: null,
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
    where: { id, tenantId, deletedAt: null },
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
      deletedAt: null,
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
    where: { id, tenantId, deletedAt: null },
    include: {
      project: { select: { id: true, name: true } },
      reporter: { select: { id: true, name: true } },
    },
  });

  if (updated && updated.reportedBy) {
    await notifyUsers(prisma, {
      tenantId,
      userIds: [updated.reportedBy],
      type: "safety_incident_resolved",
      title: `Safety Incident Resolved: ${updated.title}`,
      message: `Safety Incident #${updated.incidentNumber} ("${updated.title}") has been marked as resolved.`,
      link: `/projects/${updated.projectId}/safety`,
      preferenceKey: "notifySafetyIncident",
    });
  }

  return { data: updated };
};

export const deleteSafetyIncident = async (id: string, tenantId: string) => {
  const result = await prisma.safetyIncident.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
