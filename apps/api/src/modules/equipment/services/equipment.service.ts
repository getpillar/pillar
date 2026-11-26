import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { calculateEquipmentStatus } from "@/modules/equipment/domain/equipment.rules.js";
import { notifyUsers } from "@/common/integrations/notifications.js";
import type {
  CreateEquipmentDTO,
  UpdateEquipmentDTO,
  CheckoutEquipmentDTO,
  CheckinEquipmentDTO,
  CreateMaintenanceDTO,
  UpdateMaintenanceDTO,
  EquipmentQueryDTO,
  EquipmentHistoryQueryDTO,
  EquipmentMaintenanceQueryDTO,
  CreateEquipmentDocumentDTO,
  EquipmentDocumentQueryDTO,
} from "@/modules/equipment/schemas/equipment.schema.js";

export const invalidateEquipmentCaches = async (
  tenantId: string,
  equipmentId?: string,
) => {
  if (equipmentId) {
    await cacheService.del(`equipment:${tenantId}:${equipmentId}`);
  }
  await Promise.all([
    cacheService.invalidateByTenantAndPattern(tenantId, "equipment:*"),
    cacheService.invalidateByTenantAndPattern(
      tenantId,
      "equipment-utilization:*",
    ),
    cacheService.invalidateByTenantAndPattern(
      tenantId,
      "equipment-maintenance:*",
    ),
    cacheService.invalidateByTenantAndPattern(tenantId, "analytics:*"),
  ]);
};

export const getEquipmentList = async (
  tenantId: string,
  query: Partial<EquipmentQueryDTO> = {},
) => {
  const cacheKey = cacheService.generateListCacheKey(
    "equipment",
    tenantId,
    query as Record<string, unknown>,
  );

  const cached = await cacheService.get<{
    data: unknown[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }>(cacheKey);

  if (cached) {
    return cached;
  }

  const page = query.page || 1;
  const limit = query.limit || 50;
  const skip = (page - 1) * limit;

  const where: Record<string, unknown> = {
    tenantId,
    isActive: true,
    deletedAt: null,
  };
  if (query.category) where.category = query.category;
  if (query.status) where.status = query.status;
  if (query.condition) where.condition = query.condition;
  if (query.projectId) where.currentProjectId = query.projectId;
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: "insensitive" } },
      { assetTag: { contains: query.search, mode: "insensitive" } },
      { serialNumber: { contains: query.search, mode: "insensitive" } },
    ];
  }

  const orderBy: Record<string, "asc" | "desc"> = {};
  if (query.sortBy) {
    orderBy[query.sortBy] = query.sortOrder || "asc";
  } else {
    orderBy.category = "asc";
  }

  const [equipment, total] = await Promise.all([
    prisma.equipment.findMany({
      where,
      include: {
        currentProject: { select: { id: true, name: true } },
        _count: {
          select: {
            assignments: { where: { deletedAt: null } },
            maintenanceRecords: { where: { deletedAt: null } },
          },
        },
      },
      orderBy,
      skip,
      take: limit,
    }),
    prisma.equipment.count({ where }),
  ]);

  const now = new Date();
  const enriched = equipment.map((eq: (typeof equipment)[0]) => {
    const status = calculateEquipmentStatus(eq, now);
    return {
      ...eq,
      ...status,
    };
  });

  const result = {
    data: enriched,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };

  await cacheService.set(cacheKey, result, 300);

  return result;
};

export const getEquipmentById = async (id: string, tenantId: string) => {
  const cacheKey = `equipment:${tenantId}:${id}`;
  const cached = await cacheService.get<Record<string, unknown>>(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const equipment = await prisma.equipment.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      tenant: { select: { id: true, name: true } },
      currentProject: { select: { id: true, name: true } },
      assignments: {
        take: 10,
        orderBy: { checkedOutAt: "desc" },
        include: {
          assignedTo: { select: { id: true, name: true } },
          project: { select: { id: true, name: true } },
        },
        where: { deletedAt: null, tenantId },
      },
      maintenanceRecords: {
        take: 10,
        orderBy: { scheduledDate: "desc" },
        include: {
          performedBy: { select: { id: true, name: true } },
        },
        where: { deletedAt: null, tenantId },
      },
      documents: {
        orderBy: { createdAt: "desc" },
        include: {
          uploadedBy: { select: { id: true, name: true } },
        },
        where: { deletedAt: null },
      },
    },
  });

  if (!equipment) {
    return { error: "NOT_FOUND" };
  }

  await cacheService.set(cacheKey, equipment, 300);

  return { data: equipment };
};

export const createEquipment = async (
  params: CreateEquipmentDTO & {
    tenantId: string;
    userId: string;
  },
) => {
  const { tenantId, userId, ...body } = params;

  const existing = await prisma.equipment.findFirst({
    where: { tenantId, assetTag: String(body.assetTag), deletedAt: null },
  });
  if (existing) {
    return { error: "DUPLICATE" };
  }

  if (body.currentProjectId) {
    const project = await prisma.project.findFirst({
      where: { id: body.currentProjectId, tenantId, deletedAt: null },
    });
    if (!project) {
      return {
        error: "NOT_FOUND",
        message: "Project not found in this tenant",
      };
    }
  }

  const equipment = await prisma.equipment.create({
    data: {
      tenantId,
      assetTag: String(body.assetTag),
      name: String(body.name),
      description: body.description ? String(body.description) : undefined,
      category: String(body.category),
      subcategory: body.subcategory ? String(body.subcategory) : undefined,
      manufacturer: body.manufacturer ? String(body.manufacturer) : undefined,
      model: body.model ? String(body.model) : undefined,
      status: body.status ? String(body.status) : undefined,
      condition: body.condition ? String(body.condition) : undefined,
      currentProjectId: body.currentProjectId
        ? String(body.currentProjectId)
        : undefined,
      serialNumber: body.serialNumber ? String(body.serialNumber) : undefined,
      purchaseDate: body.purchaseDate
        ? new Date(body.purchaseDate as string)
        : undefined,
      purchasePrice: body.purchasePrice
        ? Number(body.purchasePrice)
        : undefined,
      warrantyExpiry: body.warrantyExpiry
        ? new Date(body.warrantyExpiry as string)
        : undefined,
      depreciationRate: body.depreciationRate
        ? Number(body.depreciationRate)
        : undefined,
      storageLocation: body.storageLocation
        ? String(body.storageLocation)
        : undefined,
      maintenanceIntervalDays: body.maintenanceIntervalDays
        ? Number(body.maintenanceIntervalDays)
        : undefined,
      meterReading: body.meterReading ? Number(body.meterReading) : undefined,
      meterUnit: body.meterUnit ? String(body.meterUnit) : undefined,
      imageUrl: body.imageUrl ? String(body.imageUrl) : undefined,
      notes: body.notes ? String(body.notes) : undefined,
      customFields: body.customFields
        ? JSON.parse(JSON.stringify(body.customFields))
        : undefined,
      currentValue: body.purchasePrice ? Number(body.purchasePrice) : undefined,
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "created",
      entityType: "equipment",
      entityId: equipment.id,
      entityName: `${body.assetTag}: ${body.name}`,
    },
  });

  await invalidateEquipmentCaches(tenantId);

  return { data: equipment };
};

export const updateEquipment = async (
  id: string,
  tenantId: string,
  userId: string,
  body: UpdateEquipmentDTO,
) => {
  const existing = await prisma.equipment.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  if (body.currentProjectId) {
    const project = await prisma.project.findFirst({
      where: { id: body.currentProjectId, tenantId, deletedAt: null },
    });
    if (!project) {
      return {
        error: "NOT_FOUND",
        message: "Project not found in this tenant",
      };
    }
  }

  const updateData: Record<string, unknown> = { ...body };
  if (body.purchaseDate) updateData.purchaseDate = new Date(body.purchaseDate);
  if (body.warrantyExpiry)
    updateData.warrantyExpiry = new Date(body.warrantyExpiry);

  const updated = await prisma.equipment.update({
    where: { id, tenantId },
    data: updateData,
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "updated",
      entityType: "equipment",
      entityId: id,
      entityName: `${existing.assetTag}: ${existing.name}`,
      changes: JSON.parse(JSON.stringify(body)),
    },
  });

  if (
    body.status &&
    body.status !== existing.status &&
    ["maintenance", "retired", "out_of_service"].includes(String(body.status))
  ) {
    const tenantMemberships = await prisma.tenantMembership.findMany({
      where: { tenantId, role: { in: ["owner", "admin"] } },
      select: { userId: true },
    });
    const targetUserIds = tenantMemberships.map((m) => m.userId);

    if (targetUserIds.length > 0) {
      await notifyUsers(prisma, {
        tenantId,
        actorId: userId,
        userIds: targetUserIds,
        type: "equipment_status_alert",
        title: `Equipment Status Alert: ${updated.name}`,
        message: `Equipment ${updated.assetTag} ("${updated.name}") status was changed to ${updated.status}.`,
        link: "/equipment",
        preferenceKey: "notifyEquipmentStatus",
      });
    }
  }

  await invalidateEquipmentCaches(tenantId, id);

  return { data: updated };
};

export const deleteEquipment = async (
  id: string,
  tenantId: string,
  userId?: string,
) => {
  const equipment = await prisma.equipment.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!equipment) {
    return { error: "NOT_FOUND" };
  }

  await prisma.equipment.update({
    where: { id, tenantId },
    data: {
      isActive: false,
      status: "retired",
      deletedAt: new Date(),
    },
  });

  if (userId) {
    await prisma.activityLog.create({
      data: {
        tenantId,
        userId,
        action: "deleted",
        entityType: "equipment",
        entityId: id,
        entityName: `${equipment.assetTag}: ${equipment.name}`,
      },
    });
  }

  await invalidateEquipmentCaches(tenantId, id);

  return { data: true };
};

export const checkoutEquipment = async (
  id: string,
  tenantId: string,
  userId: string,
  body: CheckoutEquipmentDTO,
) => {
  const equipment = await prisma.equipment.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!equipment) {
    return { error: "NOT_FOUND" };
  }

  if (equipment.status !== "available") {
    return {
      error: "NOT_AVAILABLE",
      message: `Equipment is currently ${equipment.status}`,
    };
  }

  if (body.projectId) {
    const project = await prisma.project.findFirst({
      where: { id: body.projectId, tenantId, deletedAt: null },
    });
    if (!project) {
      return {
        error: "NOT_FOUND",
        message: "Project not found in this tenant",
      };
    }
  }

  const [assignment] = await prisma.$transaction([
    prisma.equipmentAssignment.create({
      data: {
        tenantId,
        equipmentId: id,
        projectId: body.projectId,
        assignedToId: body.assignedToId,
        assignedById: userId,
        purpose: body.purpose,
        expectedReturnAt: body.expectedReturnAt
          ? new Date(body.expectedReturnAt)
          : undefined,
        conditionOut: body.conditionOut,
        meterOut: body.meterOut,
        notesOut: body.notesOut,
        photoOutUrl: body.photoOutUrl,
        signatureOutUrl: body.signatureOutUrl,
      },
      include: {
        assignedTo: { select: { id: true, name: true } },
        project: { select: { id: true, name: true } },
      },
    }),
    prisma.equipment.update({
      where: { id, tenantId },
      data: {
        status: "checked_out",
        condition: body.conditionOut,
        currentProjectId: body.projectId,
        meterReading: body.meterOut,
      },
    }),
  ]);

  await prisma.activityLog.create({
    data: {
      tenantId,
      projectId: body.projectId,
      userId,
      action: "checked_out",
      entityType: "equipment",
      entityId: id,
      entityName: `${equipment.assetTag}: ${equipment.name}`,
      metadata: { assignedToId: body.assignedToId },
    },
  });

  await invalidateEquipmentCaches(tenantId, id);

  return { data: assignment };
};

export const checkinEquipment = async (
  id: string,
  tenantId: string,
  userId: string,
  body: CheckinEquipmentDTO,
) => {
  const equipment = await prisma.equipment.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!equipment) {
    return { error: "NOT_FOUND" };
  }

  if (equipment.status !== "checked_out") {
    return { error: "NOT_CHECKED_OUT" };
  }

  const activeAssignment = await prisma.equipmentAssignment.findFirst({
    where: { equipmentId: id, tenantId, checkedInAt: null, deletedAt: null },
    orderBy: { checkedOutAt: "desc" },
  });

  if (!activeAssignment) {
    return { error: "NO_ASSIGNMENT" };
  }

  const [assignment] = await prisma.$transaction([
    prisma.equipmentAssignment.update({
      where: { id: activeAssignment.id, tenantId },
      data: {
        checkedInAt: new Date(),
        checkedInById: userId,
        conditionIn: body.conditionIn,
        meterIn: body.meterIn,
        notesIn: body.notesIn,
        photoInUrl: body.photoInUrl,
        signatureInUrl: body.signatureInUrl,
      },
      include: {
        assignedTo: { select: { id: true, name: true } },
        project: { select: { id: true, name: true } },
      },
    }),
    prisma.equipment.update({
      where: { id, tenantId },
      data: {
        status: "available",
        condition: body.conditionIn,
        currentProjectId: null,
        meterReading: body.meterIn,
      },
    }),
  ]);

  await prisma.activityLog.create({
    data: {
      tenantId,
      projectId: activeAssignment.projectId,
      userId,
      action: "checked_in",
      entityType: "equipment",
      entityId: id,
      entityName: `${equipment.assetTag}: ${equipment.name}`,
    },
  });

  await invalidateEquipmentCaches(tenantId, id);

  return { data: assignment };
};

export const getEquipmentHistory = async (
  id: string,
  tenantId: string,
  query?: EquipmentHistoryQueryDTO,
) => {
  const equipment = await prisma.equipment.findFirst({
    where: { id, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!equipment) {
    return { error: "NOT_FOUND" };
  }

  const page = query?.page || 1;
  const limit = query?.limit || 50;
  const skip = (page - 1) * limit;

  const where = { equipmentId: id, tenantId, deletedAt: null };

  const [history, total] = await Promise.all([
    prisma.equipmentAssignment.findMany({
      where,
      include: {
        assignedTo: { select: { id: true, name: true } },
        assignedBy: { select: { id: true, name: true } },
        checkedInBy: { select: { id: true, name: true } },
        project: { select: { id: true, name: true } },
      },
      orderBy: { checkedOutAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.equipmentAssignment.count({ where }),
  ]);

  return {
    data: history,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const scheduleMaintenance = async (
  params: CreateMaintenanceDTO & {
    tenantId: string;
    userId: string;
  },
) => {
  const { tenantId, userId, ...body } = params;

  const equipment = await prisma.equipment.findFirst({
    where: { id: body.equipmentId as string, tenantId, deletedAt: null },
  });

  if (!equipment) {
    return { error: "NOT_FOUND" };
  }

  const maintenance = await prisma.equipmentMaintenance.create({
    data: {
      tenantId,
      equipmentId: String(body.equipmentId),
      type: String(body.type),
      title: String(body.title),
      description: body.description ? String(body.description) : undefined,
      priority: body.priority ? String(body.priority) : "normal",
      scheduledDate: new Date(body.scheduledDate as string),
      dueDate: body.dueDate ? new Date(body.dueDate as string) : undefined,
      vendor: body.vendor ? String(body.vendor) : undefined,
      workOrderNumber: body.workOrderNumber
        ? String(body.workOrderNumber)
        : undefined,
    },
    include: {
      equipment: { select: { id: true, assetTag: true, name: true } },
    },
  });

  const currentNext = equipment.nextMaintenanceDate;
  const scheduledDate = new Date(body.scheduledDate as string);
  if (!currentNext || scheduledDate < currentNext) {
    await prisma.equipment.update({
      where: { id: body.equipmentId as string, tenantId },
      data: { nextMaintenanceDate: scheduledDate },
    });
  }

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "scheduled",
      entityType: "equipment_maintenance",
      entityId: maintenance.id,
      entityName: `${equipment.assetTag}: ${body.title}`,
    },
  });

  await invalidateEquipmentCaches(tenantId, String(body.equipmentId));

  return { data: maintenance };
};

export const updateMaintenanceRecord = async (
  id: string,
  tenantId: string,
  userId: string,
  body: UpdateMaintenanceDTO,
) => {
  const maintenance = await prisma.equipmentMaintenance.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      equipment: {
        select: { id: true, assetTag: true, name: true, tenantId: true },
      },
    },
  });

  if (!maintenance) {
    return { error: "NOT_FOUND" };
  }

  const updateData: Record<string, unknown> = { ...body };
  if (body.scheduledDate)
    updateData.scheduledDate = new Date(body.scheduledDate);
  if (body.dueDate) updateData.dueDate = new Date(body.dueDate);
  if (body.completedDate)
    updateData.completedDate = new Date(body.completedDate);
  if (body.nextScheduledDate)
    updateData.nextScheduledDate = new Date(body.nextScheduledDate);

  if (
    body.partsCost !== undefined ||
    body.laborCost !== undefined ||
    body.otherCost !== undefined
  ) {
    updateData.totalCost =
      (body.partsCost ?? maintenance.partsCost?.toNumber() ?? 0) +
      (body.laborCost ?? maintenance.laborCost?.toNumber() ?? 0) +
      (body.otherCost ?? maintenance.otherCost?.toNumber() ?? 0);
  }

  const updated = await prisma.equipmentMaintenance.update({
    where: { id, tenantId },
    data: updateData,
  });

  if (body.status === "completed" || body.completedDate) {
    await prisma.equipment.update({
      where: { id: maintenance.equipmentId, tenantId },
      data: {
        lastMaintenanceDate: body.completedDate
          ? new Date(body.completedDate)
          : new Date(),
        nextMaintenanceDate: body.nextScheduledDate
          ? new Date(body.nextScheduledDate)
          : undefined,
        meterReading: body.meterReading,
        condition: "good",
        status: "available",
      },
    });

    await prisma.activityLog.create({
      data: {
        tenantId,
        userId,
        action: "completed",
        entityType: "equipment_maintenance",
        entityId: id,
        entityName: `${maintenance.equipment.assetTag}: ${maintenance.title}`,
      },
    });
  }

  await invalidateEquipmentCaches(tenantId, maintenance.equipmentId);

  return { data: updated };
};

export const getDueMaintenance = async (tenantId: string, days: number) => {
  const now = new Date();
  const futureDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  const dueMaintenance = await prisma.equipmentMaintenance.findMany({
    where: {
      tenantId,
      deletedAt: null,
      status: { in: ["scheduled", "overdue"] },
      scheduledDate: { lte: futureDate },
      equipment: { deletedAt: null, isActive: true },
    },
    include: {
      equipment: {
        select: { id: true, assetTag: true, name: true, category: true },
      },
      performedBy: { select: { id: true, name: true } },
    },
    orderBy: { scheduledDate: "asc" },
    take: 50,
  });

  const enriched = dueMaintenance.map((m) => ({
    ...m,
    isOverdue: new Date(m.scheduledDate) < now,
    daysUntilDue: Math.ceil(
      (new Date(m.scheduledDate).getTime() - now.getTime()) /
        (1000 * 60 * 60 * 24),
    ),
  }));

  return { data: enriched };
};

export interface EquipmentAnalyticsData {
  summary: {
    totalEquipment: number;
    checkedOutNow: number;
    utilizationRate: number;
    totalPurchaseValue: number;
    totalCurrentValue: number;
    assignmentsInPeriod: number;
  };
  byStatus: Record<string, number>;
  byCategory: Record<string, number>;
  maintenance: {
    completedCount: number;
    totalCost: number;
  };
  period: { startDate: Date; endDate: Date };
}

export const getEquipmentAnalytics = async (
  tenantId: string,
  startDate: Date,
  endDate: Date,
): Promise<{ data: EquipmentAnalyticsData }> => {
  const cacheKey = cacheService.generateListCacheKey("analytics", tenantId, {
    type: "equipment",
    startDate: startDate.toISOString().slice(0, 10),
    endDate: endDate.toISOString().slice(0, 10),
  });

  const cached = await cacheService.get<EquipmentAnalyticsData>(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const byStatus = await prisma.equipment.groupBy({
    by: ["status"],
    where: { tenantId, isActive: true, deletedAt: null },
    _count: true,
  });

  const byCategory = await prisma.equipment.groupBy({
    by: ["category"],
    where: { tenantId, isActive: true, deletedAt: null },
    _count: true,
  });

  const valueResult = await prisma.equipment.aggregate({
    where: { tenantId, isActive: true, deletedAt: null },
    _sum: { currentValue: true, purchasePrice: true },
  });

  const assignmentStats = await prisma.equipmentAssignment.findMany({
    where: {
      tenantId,
      deletedAt: null,
      checkedOutAt: { gte: startDate, lte: endDate },
    },
    select: {
      checkedOutAt: true,
      checkedInAt: true,
      equipmentId: true,
    },
  });

  const totalEquipment = await prisma.equipment.count({
    where: { tenantId, isActive: true, deletedAt: null },
  });

  const checkedOutNow = await prisma.equipment.count({
    where: { tenantId, isActive: true, status: "checked_out", deletedAt: null },
  });

  const utilizationRate =
    totalEquipment > 0 ? (checkedOutNow / totalEquipment) * 100 : 0;

  const maintenanceCosts = await prisma.equipmentMaintenance.aggregate({
    where: {
      tenantId,
      deletedAt: null,
      status: "completed",
      completedDate: { gte: startDate, lte: endDate },
    },
    _sum: { totalCost: true },
    _count: true,
  });

  const resultData = {
    summary: {
      totalEquipment,
      checkedOutNow,
      utilizationRate: Math.round(utilizationRate * 100) / 100,
      totalPurchaseValue: valueResult._sum.purchasePrice?.toNumber() || 0,
      totalCurrentValue: valueResult._sum.currentValue?.toNumber() || 0,
      assignmentsInPeriod: assignmentStats.length,
    },
    byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
    byCategory: Object.fromEntries(
      byCategory.map((c) => [c.category, c._count]),
    ),
    maintenance: {
      completedCount: maintenanceCosts._count,
      totalCost: maintenanceCosts._sum.totalCost?.toNumber() || 0,
    },
    period: { startDate, endDate },
  };

  await cacheService.set(cacheKey, resultData, 300);

  return {
    data: resultData,
  };
};

export const getMaintenanceList = async (
  tenantId: string,
  query: Partial<EquipmentMaintenanceQueryDTO> = {},
) => {
  const cacheKey = cacheService.generateListCacheKey(
    "equipment-maintenance",
    tenantId,
    query as Record<string, unknown>,
  );

  const cached = await cacheService.get<{
    data: unknown[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }>(cacheKey);

  if (cached) {
    return cached;
  }

  const page = query.page || 1;
  const limit = query.limit || 50;
  const skip = (page - 1) * limit;

  const where: Record<string, unknown> = {
    tenantId,
    deletedAt: null,
  };
  if (query.equipmentId) where.equipmentId = query.equipmentId;
  if (query.type) where.type = query.type;
  if (query.status) where.status = query.status;
  if (query.priority) where.priority = query.priority;
  if (query.from || query.to) {
    const dateFilter: Record<string, Date> = {};
    if (query.from) dateFilter.gte = new Date(query.from);
    if (query.to) dateFilter.lte = new Date(query.to);
    where.scheduledDate = dateFilter;
  }

  const [maintenance, total] = await Promise.all([
    prisma.equipmentMaintenance.findMany({
      where,
      include: {
        equipment: {
          select: { id: true, assetTag: true, name: true, category: true },
        },
        performedBy: { select: { id: true, name: true } },
      },
      orderBy: { scheduledDate: "desc" },
      skip,
      take: limit,
    }),
    prisma.equipmentMaintenance.count({ where }),
  ]);

  const result = {
    data: maintenance,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };

  await cacheService.set(cacheKey, result, 300);

  return result;
};

export const getMaintenanceById = async (id: string, tenantId: string) => {
  const maintenance = await prisma.equipmentMaintenance.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      equipment: {
        select: { id: true, assetTag: true, name: true, category: true },
      },
      performedBy: { select: { id: true, name: true } },
    },
  });

  if (!maintenance) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: maintenance };
};

export const deleteMaintenanceRecord = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const maintenance = await prisma.equipmentMaintenance.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: { equipment: { select: { assetTag: true, name: true } } },
  });

  if (!maintenance) {
    return { error: "NOT_FOUND" as const };
  }

  await prisma.equipmentMaintenance.update({
    where: { id, tenantId },
    data: {
      deletedAt: new Date(),
      status: "cancelled",
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "cancelled",
      entityType: "equipment_maintenance",
      entityId: id,
      entityName: `${maintenance.equipment.assetTag}: ${maintenance.title}`,
    },
  });

  await invalidateEquipmentCaches(tenantId, maintenance.equipmentId);

  return { success: true };
};

export const getEquipmentDocuments = async (
  equipmentId: string,
  tenantId: string,
  query?: Partial<EquipmentDocumentQueryDTO>,
) => {
  const equipment = await prisma.equipment.findFirst({
    where: { id: equipmentId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!equipment) {
    return { error: "NOT_FOUND" as const };
  }

  const where: Record<string, unknown> = {
    tenantId,
    equipmentId,
    deletedAt: null,
  };
  if (query?.type) where.type = query.type;

  const documents = await prisma.equipmentDocument.findMany({
    where,
    include: {
      uploadedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return { data: documents };
};

export const addEquipmentDocument = async (
  equipmentId: string,
  tenantId: string,
  userId: string,
  body: CreateEquipmentDocumentDTO,
) => {
  const equipment = await prisma.equipment.findFirst({
    where: { id: equipmentId, tenantId, deletedAt: null },
    select: { id: true, assetTag: true, name: true },
  });

  if (!equipment) {
    return { error: "NOT_FOUND" as const };
  }

  const document = await prisma.equipmentDocument.create({
    data: {
      tenantId,
      equipmentId,
      name: body.name,
      type: body.type,
      fileUrl: body.fileUrl,
      fileSize: body.fileSize,
      mimeType: body.mimeType,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : undefined,
      reminderDays: body.reminderDays,
      uploadedById: userId,
    },
    include: {
      uploadedBy: { select: { id: true, name: true, email: true } },
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "uploaded_document",
      entityType: "equipment",
      entityId: equipmentId,
      entityName: `${equipment.assetTag}: ${body.name}`,
    },
  });

  await invalidateEquipmentCaches(tenantId, equipmentId);

  return { data: document };
};

export const deleteEquipmentDocument = async (
  documentId: string,
  tenantId: string,
  userId: string,
) => {
  const document = await prisma.equipmentDocument.findFirst({
    where: {
      id: documentId,
      tenantId,
      deletedAt: null,
      equipment: { tenantId, deletedAt: null },
    },
    include: {
      equipment: { select: { id: true, assetTag: true, name: true } },
    },
  });

  if (!document) {
    return { error: "NOT_FOUND" as const };
  }

  await prisma.equipmentDocument.update({
    where: { id: documentId, tenantId },
    data: { deletedAt: new Date() },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "deleted_document",
      entityType: "equipment",
      entityId: document.equipment.id,
      entityName: `${document.equipment.assetTag}: ${document.name}`,
    },
  });

  await invalidateEquipmentCaches(tenantId, document.equipment.id);

  return { success: true };
};
