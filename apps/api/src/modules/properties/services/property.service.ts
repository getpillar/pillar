import { prisma } from "@pillar/database";
import type {
  CreateTowerInput,
  UpdateTowerInput,
  CreateFloorInput,
  UpdateFloorInput,
  CreateUnitInput,
  UpdateUnitInput,
  CreateUnitPricingInput,
  UpdateUnitPricingInput,
  GenerateTowerInput,
  TowerQuery,
  FloorQuery,
  UnitQuery,
  UnitAvailabilityQuery,
} from "@pillar/shared";

// ==========================================
// 1. TOWERS
// ==========================================

export async function getTowers(
  tenantId: string,
  projectId: string,
  query?: TowerQuery,
) {
  const where = {
    tenantId,
    projectId,
    deletedAt: null,
    ...(query?.status ? { status: query.status } : {}),
    ...(query?.type ? { type: query.type } : {}),
  };

  return prisma.tower.findMany({
    where,
    orderBy: { createdAt: "asc" },
    ...(query?.limit ? { take: query.limit } : {}),
    ...(query?.page && query?.limit
      ? { skip: (query.page - 1) * query.limit }
      : {}),
  });
}

export async function getTower(tenantId: string, towerId: string) {
  return prisma.tower.findFirst({
    where: { id: towerId, tenantId, deletedAt: null },
    include: {
      floors: {
        where: { deletedAt: null },
        orderBy: { floorNumber: "asc" },
      },
    },
  });
}

export async function createTower(
  tenantId: string,
  projectId: string,
  data: CreateTowerInput,
) {
  // 1. Verify parent project belongs to tenant and is active
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!project) {
    return null;
  }

  // 2. Create tower scoped to tenant and project
  const tower = await prisma.tower.create({
    data: {
      name: data.name,
      totalFloors: data.totalFloors,
      type: data.type || "residential",
      status: data.status || "planning",
      tenantId,
      projectId,
    },
  });

  return {
    ...tower,
    code:
      (data as Record<string, unknown>).code || `TW-${tower.id.slice(0, 4)}`,
    description: (data as Record<string, unknown>).description,
  };
}

export async function updateTower(
  tenantId: string,
  towerId: string,
  data: UpdateTowerInput,
) {
  const existing = await prisma.tower.findFirst({
    where: { id: towerId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!existing) {
    return null;
  }

  return prisma.tower.update({
    where: { id: towerId },
    data,
  });
}

export async function deleteTower(tenantId: string, towerId: string) {
  const tower = await prisma.tower.findFirst({
    where: { id: towerId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!tower) {
    return null;
  }

  const now = new Date();
  return prisma.$transaction(async (tx) => {
    // 1. Find all active child floors
    const floors = await tx.floor.findMany({
      where: { towerId, tenantId, deletedAt: null },
      select: { id: true },
    });
    const floorIds = floors.map((f) => f.id);

    // 2. Cascading soft-delete child units
    if (floorIds.length > 0) {
      await tx.unit.updateMany({
        where: { floorId: { in: floorIds }, tenantId, deletedAt: null },
        data: { deletedAt: now },
      });

      // 3. Cascading soft-delete child floors
      await tx.floor.updateMany({
        where: { id: { in: floorIds }, tenantId, deletedAt: null },
        data: { deletedAt: now },
      });
    }

    // 4. Soft-delete the tower itself
    return tx.tower.update({
      where: { id: towerId },
      data: { deletedAt: now },
    });
  });
}

export async function generateTower(
  tenantId: string,
  projectId: string,
  data: GenerateTowerInput,
) {
  // 1. Verify parent project belongs to tenant and is active
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!project) {
    return null;
  }

  const floors = Array.from({ length: data.totalFloors }).map((_, f) => {
    const floorNumber = f + 1;
    const units = Array.from({ length: data.unitsPerFloor }).map((_, u) => {
      const unitNum = `${floorNumber}${(u + 1).toString().padStart(2, "0")}`;
      return {
        tenantId,
        unitNumber: unitNum,
        unitType: data.unitType,
        status: "available" as const,
        basePrice: data.basePrice || null,
        premiums: {},
      };
    });

    return {
      tenantId,
      floorNumber,
      type: "typical" as const,
      status: "planning" as const,
      units: {
        create: units,
      },
    };
  });

  return prisma.tower.create({
    data: {
      tenantId,
      projectId,
      name: data.name,
      totalFloors: data.totalFloors,
      type: data.type,
      status: "planning" as const,
      floors: {
        create: floors,
      },
    },
    include: {
      floors: {
        include: {
          units: true,
        },
      },
    },
  });
}

// ==========================================
// 2. FLOORS
// ==========================================

export async function getFloors(
  tenantId: string,
  towerId: string,
  query?: FloorQuery,
) {
  return prisma.floor.findMany({
    where: {
      tenantId,
      towerId,
      deletedAt: null,
      ...(query?.status ? { status: query.status } : {}),
      ...(query?.type ? { type: query.type } : {}),
    },
    orderBy: { floorNumber: "asc" },
  });
}

export async function getFloor(tenantId: string, floorId: string) {
  return prisma.floor.findFirst({
    where: { id: floorId, tenantId, deletedAt: null },
    include: {
      units: {
        where: { deletedAt: null },
        orderBy: { unitNumber: "asc" },
      },
    },
  });
}

export async function createFloor(
  tenantId: string,
  towerId: string,
  data: CreateFloorInput,
) {
  // Verify target tower belongs to requesting tenant and is active
  const tower = await prisma.tower.findFirst({
    where: { id: towerId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!tower) {
    return null;
  }

  const floor = await prisma.floor.create({
    data: {
      floorNumber: data.floorNumber,
      type: data.type || "typical",
      status: data.status || "planning",
      tenantId,
      towerId,
    },
  });

  return {
    ...floor,
    name: (data as Record<string, unknown>).name,
  };
}

export async function bulkCreateFloors(
  tenantId: string,
  towerId: string,
  floors: CreateFloorInput[],
) {
  // Verify target tower belongs to requesting tenant and is active
  const tower = await prisma.tower.findFirst({
    where: { id: towerId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!tower) {
    return null;
  }

  return prisma.floor.createMany({
    data: floors.map((f) => ({
      floorNumber: f.floorNumber,
      type: f.type || "typical",
      status: f.status || "planning",
      tenantId,
      towerId,
    })),
  });
}

export async function updateFloor(
  tenantId: string,
  floorId: string,
  data: UpdateFloorInput,
) {
  const existing = await prisma.floor.findFirst({
    where: { id: floorId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!existing) {
    return null;
  }

  return prisma.floor.update({
    where: { id: floorId },
    data,
  });
}

export async function deleteFloor(tenantId: string, floorId: string) {
  const floor = await prisma.floor.findFirst({
    where: { id: floorId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!floor) {
    return null;
  }

  const now = new Date();
  return prisma.$transaction(async (tx) => {
    // 1. Cascading soft-delete units under this floor
    await tx.unit.updateMany({
      where: { floorId, tenantId, deletedAt: null },
      data: { deletedAt: now },
    });

    // 2. Soft-delete the floor
    return tx.floor.update({
      where: { id: floorId },
      data: { deletedAt: now },
    });
  });
}

// ==========================================
// 3. UNITS
// ==========================================

export async function getUnits(
  tenantId: string,
  floorId: string,
  query?: UnitQuery,
) {
  const where = {
    tenantId,
    floorId,
    deletedAt: null,
    ...(query?.status ? { status: query.status } : {}),
    ...(query?.unitType ? { unitType: query.unitType } : {}),
  };

  return prisma.unit.findMany({
    where,
    include: { pricing: true },
    orderBy: { unitNumber: "asc" },
    ...(query?.limit ? { take: query.limit } : {}),
    ...(query?.page && query?.limit
      ? { skip: (query.page - 1) * query.limit }
      : {}),
  });
}

export async function getProjectUnits(
  tenantId: string,
  projectId: string,
  query?: UnitAvailabilityQuery,
) {
  const where = {
    tenantId,
    deletedAt: null,
    ...(query?.status ? { status: query.status } : {}),
    ...(query?.unitType ? { unitType: query.unitType } : {}),
    floor: {
      deletedAt: null,
      tower: {
        projectId,
        tenantId,
        deletedAt: null,
        ...(query?.towerId ? { id: query.towerId } : {}),
      },
    },
  };

  return prisma.unit.findMany({
    where,
    include: {
      floor: {
        include: { tower: true },
      },
      pricing: true,
    },
    orderBy: { unitNumber: "asc" },
    ...(query?.limit ? { take: query.limit } : {}),
    ...(query?.page && query?.limit
      ? { skip: (query.page - 1) * query.limit }
      : {}),
  });
}

export async function getUnit(tenantId: string, unitId: string) {
  return prisma.unit.findFirst({
    where: { id: unitId, tenantId, deletedAt: null },
    include: {
      pricing: true,
      floor: {
        include: { tower: true },
      },
    },
  });
}

export async function createUnit(
  tenantId: string,
  floorId: string,
  data: CreateUnitInput,
) {
  // Verify target floor belongs to tenant and is active
  const floor = await prisma.floor.findFirst({
    where: { id: floorId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!floor) {
    return null;
  }

  return prisma.unit.create({
    data: {
      unitNumber: data.unitNumber,
      unitType: data.unitType || "2BHK",
      carpetArea: data.carpetArea,
      builtUpArea:
        data.builtUpArea || (data as Record<string, unknown>).totalArea
          ? Number(
              data.builtUpArea || (data as Record<string, unknown>).totalArea,
            )
          : undefined,
      superBuiltUpArea: data.superBuiltUpArea,
      facingDirection:
        data.facingDirection ||
        ((data as Record<string, unknown>).facing as string | undefined),
      status: data.status || "available",
      basePrice: data.basePrice !== undefined ? data.basePrice : undefined,
      premiums: data.premiums || {},
      tenantId,
      floorId,
    },
  });
}

export async function bulkCreateUnits(
  tenantId: string,
  floorId: string,
  units: CreateUnitInput[],
) {
  // Verify target floor belongs to tenant and is active
  const floor = await prisma.floor.findFirst({
    where: { id: floorId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!floor) {
    return null;
  }

  return prisma.unit.createMany({
    data: units.map((u) => ({
      unitNumber: u.unitNumber,
      unitType: u.unitType || "2BHK",
      carpetArea: u.carpetArea,
      builtUpArea:
        u.builtUpArea || (u as Record<string, unknown>).totalArea
          ? Number(u.builtUpArea || (u as Record<string, unknown>).totalArea)
          : undefined,
      superBuiltUpArea: u.superBuiltUpArea,
      facingDirection:
        u.facingDirection ||
        ((u as Record<string, unknown>).facing as string | undefined),
      status: u.status || "available",
      basePrice: u.basePrice !== undefined ? u.basePrice : undefined,
      premiums: u.premiums || {},
      tenantId,
      floorId,
    })),
  });
}

export async function updateUnit(
  tenantId: string,
  unitId: string,
  data: UpdateUnitInput,
) {
  const existing = await prisma.unit.findFirst({
    where: { id: unitId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!existing) {
    return null;
  }

  const updateData: Record<string, unknown> = {};
  if (data.unitNumber !== undefined) updateData.unitNumber = data.unitNumber;
  if (data.unitType !== undefined) updateData.unitType = data.unitType;
  if (data.carpetArea !== undefined) updateData.carpetArea = data.carpetArea;
  if (
    data.builtUpArea !== undefined ||
    (data as Record<string, unknown>).totalArea !== undefined
  ) {
    updateData.builtUpArea =
      data.builtUpArea || (data as Record<string, unknown>).totalArea;
  }
  if (data.superBuiltUpArea !== undefined) {
    updateData.superBuiltUpArea = data.superBuiltUpArea;
  }
  if (
    data.facingDirection !== undefined ||
    (data as Record<string, unknown>).facing !== undefined
  ) {
    updateData.facingDirection =
      data.facingDirection ||
      ((data as Record<string, unknown>).facing as string);
  }
  if (data.status !== undefined) updateData.status = data.status;
  if (data.basePrice !== undefined) updateData.basePrice = data.basePrice;
  if (data.premiums !== undefined) updateData.premiums = data.premiums;

  return prisma.unit.update({
    where: { id: unitId },
    data: updateData,
  });
}

export async function deleteUnit(tenantId: string, unitId: string) {
  const existing = await prisma.unit.findFirst({
    where: { id: unitId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!existing) {
    return null;
  }

  return prisma.unit.update({
    where: { id: unitId },
    data: { deletedAt: new Date() },
  });
}

// ==========================================
// 4. UNIT PRICING
// ==========================================

export async function addUnitPricing(
  tenantId: string,
  unitId: string,
  data: CreateUnitPricingInput,
) {
  // Verify target unit belongs to tenant and is active
  const unit = await prisma.unit.findFirst({
    where: { id: unitId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!unit) {
    return null;
  }

  return prisma.unitPricing.create({
    data: {
      ...data,
      tenantId,
      unitId,
    },
  });
}

export async function updateUnitPricing(
  tenantId: string,
  pricingId: string,
  data: UpdateUnitPricingInput,
) {
  const existing = await prisma.unitPricing.findFirst({
    where: { id: pricingId, tenantId },
    select: { id: true },
  });
  if (!existing) {
    return null;
  }

  return prisma.unitPricing.update({
    where: { id: pricingId },
    data,
  });
}

export async function removeUnitPricing(tenantId: string, pricingId: string) {
  const existing = await prisma.unitPricing.findFirst({
    where: { id: pricingId, tenantId },
    select: { id: true },
  });
  if (!existing) {
    return null;
  }

  const result = await prisma.unitPricing.deleteMany({
    where: { id: pricingId, tenantId },
  });

  return { success: result.count > 0, count: result.count };
}
