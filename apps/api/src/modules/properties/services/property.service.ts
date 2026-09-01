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
} from "@pillar/shared";

// --- TOWERS ---

export async function getTowers(tenantId: string, projectId: string) {
  return prisma.tower.findMany({
    where: { tenantId, projectId, deletedAt: null },
    orderBy: { createdAt: "asc" },
  });
}

export async function getTower(tenantId: string, towerId: string) {
  return prisma.tower.findUnique({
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
  return prisma.tower.update({
    where: { id: towerId, tenantId },
    data,
  });
}

export async function deleteTower(tenantId: string, towerId: string) {
  return prisma.tower.update({
    where: { id: towerId, tenantId },
    data: { deletedAt: new Date() },
  });
}

export async function generateTower(
  tenantId: string,
  projectId: string,
  data: import("@pillar/shared").GenerateTowerInput,
) {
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

// --- FLOORS ---

export async function getFloors(tenantId: string, towerId: string) {
  return prisma.floor.findMany({
    where: { tenantId, towerId, deletedAt: null },
    orderBy: { floorNumber: "asc" },
  });
}

export async function createFloor(
  tenantId: string,
  towerId: string,
  data: CreateFloorInput,
) {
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
  return prisma.floor.createMany({
    data: floors.map((f) => ({
      ...f,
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
  return prisma.floor.update({
    where: { id: floorId, tenantId },
    data,
  });
}

export async function deleteFloor(tenantId: string, floorId: string) {
  return prisma.floor.update({
    where: { id: floorId, tenantId },
    data: { deletedAt: new Date() },
  });
}

// --- UNITS ---

export async function getUnits(tenantId: string, floorId: string) {
  return prisma.unit.findMany({
    where: { tenantId, floorId, deletedAt: null },
    include: { pricing: true },
    orderBy: { unitNumber: "asc" },
  });
}

export async function getProjectUnits(tenantId: string, projectId: string) {
  return prisma.unit.findMany({
    where: {
      tenantId,
      deletedAt: null,
      floor: {
        tower: {
          projectId,
          deletedAt: null,
        },
        deletedAt: null,
      },
    },
    include: {
      floor: {
        include: { tower: true },
      },
      pricing: true,
    },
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
  return prisma.unit.createMany({
    data: units.map((u) => ({
      ...u,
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
    where: { id: unitId, tenantId },
    data: updateData,
  });
}

export async function deleteUnit(tenantId: string, unitId: string) {
  return prisma.unit.update({
    where: { id: unitId, tenantId },
    data: { deletedAt: new Date() },
  });
}

// --- UNIT PRICING ---

export async function addUnitPricing(
  tenantId: string,
  unitId: string,
  data: CreateUnitPricingInput,
) {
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
  return prisma.unitPricing.update({
    where: { id: pricingId, tenantId },
    data,
  });
}

export async function removeUnitPricing(tenantId: string, pricingId: string) {
  return prisma.unitPricing.delete({
    where: { id: pricingId, tenantId },
  });
}
