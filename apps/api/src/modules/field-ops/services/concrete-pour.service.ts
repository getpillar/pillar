import { prisma } from "@pillar/database";

export interface CreateConcretePourData {
  ticketNumber: string;
  supplier: string;
  mixDesign: string;
  volume: number;
  unit?: string;
  dispatchTime?: string;
  arrivalTime?: string;
  pourStartTime?: string;
  finishTime?: string;
  slump?: number;
  airContent?: number;
  temperature?: number;
  location?: string;
  notes?: string;
  budgetItemId?: string;
}

export interface UpdateConcretePourData extends Partial<CreateConcretePourData> {}

export const concretePourService = {
  async getPours(
    tenantId: string,
    projectId: string,
    options?: { page?: number; limit?: number },
  ) {
    const page = options?.page && options.page > 0 ? options.page : 1;
    const limit = options?.limit && options.limit > 0 ? options.limit : 50;
    const skip = (page - 1) * limit;

    return prisma.concretePour.findMany({
      where: { tenantId, projectId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip,
    });
  },

  async getPourById(id: string, tenantId: string) {
    return prisma.concretePour.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
  },

  async createPour(
    tenantId: string,
    projectId: string,
    userId: string,
    data: CreateConcretePourData,
  ) {
    const project = await prisma.project.findFirst({
      where: { id: projectId, tenantId, deletedAt: null },
      select: { id: true },
    });

    if (!project) {
      throw new Error("Project not found in this tenant");
    }

    // If tied to a budget item, we must enforce that the total poured volume does not exceed estimatedQuantity
    if (data.budgetItemId) {
      const budgetItem = await prisma.budgetItem.findFirst({
        where: { id: data.budgetItemId, tenantId, projectId, deletedAt: null },
      });

      if (!budgetItem) {
        throw new Error("Budget item not found");
      }

      if (budgetItem.estimatedQuantity) {
        const existingPours = await prisma.concretePour.aggregate({
          where: { budgetItemId: data.budgetItemId, tenantId, deletedAt: null },
          _sum: { volume: true },
        });

        const currentTotal = existingPours._sum.volume?.toNumber() || 0;
        if (
          currentTotal + data.volume >
          budgetItem.estimatedQuantity.toNumber()
        ) {
          throw new Error(
            `Cannot exceed estimated budget quantity of ${budgetItem.estimatedQuantity.toNumber()} ${budgetItem.unit || "units"}. Current total: ${currentTotal}, Attempting to add: ${data.volume}`,
          );
        }
      }
    }

    return prisma.concretePour.create({
      data: {
        tenantId,
        projectId,
        createdBy: userId,
        ticketNumber: data.ticketNumber,
        supplier: data.supplier,
        mixDesign: data.mixDesign,
        volume: data.volume,
        unit: data.unit || "CY",
        dispatchTime: data.dispatchTime ? new Date(data.dispatchTime) : null,
        arrivalTime: data.arrivalTime ? new Date(data.arrivalTime) : null,
        pourStartTime: data.pourStartTime ? new Date(data.pourStartTime) : null,
        finishTime: data.finishTime ? new Date(data.finishTime) : null,
        slump: data.slump,
        airContent: data.airContent,
        temperature: data.temperature,
        location: data.location,
        notes: data.notes,
        budgetItemId: data.budgetItemId,
      },
    });
  },

  async updatePour(id: string, tenantId: string, data: UpdateConcretePourData) {
    const existing = await prisma.concretePour.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!existing) {
      throw new Error("Concrete pour not found");
    }

    const budgetItemId =
      data.budgetItemId !== undefined
        ? data.budgetItemId
        : existing.budgetItemId;

    // Check volume limit again if volume is being updated and there is an associated budget item
    if (
      budgetItemId &&
      data.volume !== undefined &&
      data.volume !== existing.volume.toNumber()
    ) {
      const budgetItem = await prisma.budgetItem.findFirst({
        where: { id: budgetItemId, tenantId, deletedAt: null },
      });

      if (budgetItem && budgetItem.estimatedQuantity) {
        const otherPours = await prisma.concretePour.aggregate({
          where: { budgetItemId, tenantId, id: { not: id }, deletedAt: null },
          _sum: { volume: true },
        });

        const otherTotal = otherPours._sum.volume?.toNumber() || 0;
        if (
          otherTotal + data.volume >
          budgetItem.estimatedQuantity.toNumber()
        ) {
          throw new Error(
            `Cannot exceed estimated budget quantity of ${budgetItem.estimatedQuantity.toNumber()} ${budgetItem.unit || "units"}. Other pours total: ${otherTotal}, Attempting to update to: ${data.volume}`,
          );
        }
      }
    }

    return prisma.concretePour.update({
      where: { id, tenantId },
      data: {
        ticketNumber: data.ticketNumber,
        supplier: data.supplier,
        mixDesign: data.mixDesign,
        volume: data.volume,
        unit: data.unit,
        dispatchTime: data.dispatchTime
          ? new Date(data.dispatchTime)
          : data.dispatchTime === null
            ? null
            : undefined,
        arrivalTime: data.arrivalTime
          ? new Date(data.arrivalTime)
          : data.arrivalTime === null
            ? null
            : undefined,
        pourStartTime: data.pourStartTime
          ? new Date(data.pourStartTime)
          : data.pourStartTime === null
            ? null
            : undefined,
        finishTime: data.finishTime
          ? new Date(data.finishTime)
          : data.finishTime === null
            ? null
            : undefined,
        slump: data.slump,
        airContent: data.airContent,
        temperature: data.temperature,
        location: data.location,
        notes: data.notes,
        budgetItemId: data.budgetItemId,
      },
    });
  },

  async deletePour(id: string, tenantId: string) {
    const existing = await prisma.concretePour.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!existing) {
      return null;
    }

    return prisma.concretePour.update({
      where: { id, tenantId },
      data: { deletedAt: new Date() },
    });
  },
};
