import type { z } from "zod";
import { prisma, Prisma } from "@pillar/database";
import { createWorkerSchema, type UpdateWorkerInput } from "@pillar/shared";
import type { ListWorkersQuery } from "@/modules/labor/schemas/labor.schema.js";

export type CreateWorkerServiceInput = z.input<typeof createWorkerSchema> & {
  tenantId: string;
};

const formatWorker = <T extends Record<string, unknown> | null>(
  worker: T,
): T => {
  if (!worker) return worker;
  if ("hourlyRate" in worker) {
    const rawRate = (worker as { hourlyRate?: unknown }).hourlyRate;
    return {
      ...worker,
      hourlyRate:
        rawRate !== null && rawRate !== undefined ? Number(rawRate) : undefined,
    };
  }
  return worker;
};

export const getWorkers = async (
  tenantId: string,
  query: Partial<ListWorkersQuery> = {},
) => {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const skip = (page - 1) * limit;

  const where: Prisma.WorkerWhereInput = {
    tenantId,
    isActive: true,
  };

  if (query.trade) {
    where.trade = query.trade;
  }

  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: "insensitive" } },
      { employeeId: { contains: query.search, mode: "insensitive" } },
      { role: { contains: query.search, mode: "insensitive" } },
    ];
  }

  const [workers, total] = await Promise.all([
    prisma.worker.findMany({
      where,
      include: {
        skills: { where: { deletedAt: null } },
      },
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: limit,
    }),
    prisma.worker.count({ where }),
  ]);

  return {
    data: workers.map(formatWorker),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getWorkerById = async (id: string, tenantId: string) => {
  const worker = await prisma.worker.findFirst({
    where: { id, tenantId, isActive: true },
    include: {
      skills: { where: { deletedAt: null } },
      shifts: {
        where: {
          shiftDate: { gte: new Date() },
          deletedAt: null,
        },
        orderBy: { shiftDate: "asc" },
        take: 10,
      },
    },
  });

  if (!worker) {
    return { error: "NOT_FOUND" };
  }

  return { data: formatWorker(worker) };
};

export const createWorker = async (params: CreateWorkerServiceInput) => {
  const {
    tenantId,
    name,
    role,
    employeeId,
    email,
    phone,
    userId,
    classification,
    trade,
    unionLocal,
    certifications,
    status,
    hourlyRate,
    maxHoursPerWeek,
    overtimeAllowed,
    homeProjectId,
    notes,
  } = params;

  const prismaData: Prisma.WorkerUncheckedCreateInput = {
    tenantId,
    name,
    role,
    employeeId: employeeId ?? null,
    email: email ? email : null,
    phone: phone ?? null,
    userId: userId ?? null,
    classification: classification ?? "journeyman",
    trade: trade ?? null,
    unionLocal: unionLocal ?? null,
    hourlyRate:
      hourlyRate !== undefined && hourlyRate !== null
        ? new Prisma.Decimal(hourlyRate)
        : null,
    certifications: (certifications ?? []) as Prisma.InputJsonValue,
    status: status ?? "active",
    maxHoursPerWeek: maxHoursPerWeek ?? 40,
    overtimeAllowed: overtimeAllowed ?? true,
    homeProjectId: homeProjectId ?? null,
    notes: notes ?? null,
  };

  const worker = await prisma.worker.create({
    data: prismaData,
  });

  return {
    data: {
      ...worker,
      hourlyRate:
        worker.hourlyRate !== null && worker.hourlyRate !== undefined
          ? Number(worker.hourlyRate)
          : hourlyRate !== undefined && hourlyRate !== null
            ? Number(hourlyRate)
            : undefined,
    },
  };
};

export const updateWorker = async (
  id: string,
  tenantId: string,
  data: UpdateWorkerInput,
) => {
  const { hourlyRate, ...updateFields } = data;

  const prismaData: Prisma.WorkerUpdateManyMutationInput = {};

  if (hourlyRate !== undefined) {
    prismaData.hourlyRate =
      hourlyRate !== null ? new Prisma.Decimal(hourlyRate) : null;
  }
  if (updateFields.name !== undefined) prismaData.name = updateFields.name;
  if (updateFields.employeeId !== undefined)
    prismaData.employeeId = updateFields.employeeId;
  if (updateFields.email !== undefined)
    prismaData.email = updateFields.email ? updateFields.email : null;
  if (updateFields.phone !== undefined) prismaData.phone = updateFields.phone;
  if (updateFields.userId !== undefined)
    prismaData.userId = updateFields.userId;
  if (updateFields.role !== undefined) prismaData.role = updateFields.role;
  if (updateFields.classification !== undefined)
    prismaData.classification = updateFields.classification;
  if (updateFields.trade !== undefined) prismaData.trade = updateFields.trade;
  if (updateFields.unionLocal !== undefined)
    prismaData.unionLocal = updateFields.unionLocal;
  if (updateFields.certifications !== undefined) {
    prismaData.certifications =
      updateFields.certifications as Prisma.InputJsonValue;
  }
  if (updateFields.status !== undefined)
    prismaData.status = updateFields.status;
  if (updateFields.maxHoursPerWeek !== undefined)
    prismaData.maxHoursPerWeek = updateFields.maxHoursPerWeek;
  if (updateFields.overtimeAllowed !== undefined)
    prismaData.overtimeAllowed = updateFields.overtimeAllowed;
  if (updateFields.homeProjectId !== undefined)
    prismaData.homeProjectId = updateFields.homeProjectId;
  if (updateFields.notes !== undefined) prismaData.notes = updateFields.notes;
  if (updateFields.isActive !== undefined)
    prismaData.isActive = updateFields.isActive;

  const result = await prisma.worker.updateMany({
    where: { id, tenantId, isActive: true },
    data: prismaData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.worker.findFirst({
    where: { id, tenantId },
    include: { skills: { where: { deletedAt: null } } },
  });

  return {
    data: updated
      ? {
          ...updated,
          hourlyRate:
            updated.hourlyRate !== null && updated.hourlyRate !== undefined
              ? Number(updated.hourlyRate)
              : hourlyRate !== undefined && hourlyRate !== null
                ? Number(hourlyRate)
                : undefined,
        }
      : updated,
  };
};

export const deleteWorker = async (id: string, tenantId: string) => {
  const result = await prisma.worker.updateMany({
    where: { id, tenantId },
    data: { isActive: false, status: "terminated" },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const createWorkerSkill = async (
  id: string,
  tenantId: string,
  data: {
    skillName: string;
    proficiency?: string;
    certRequired?: boolean;
  },
) => {
  const worker = await prisma.worker.findFirst({
    where: { id, tenantId, isActive: true },
  });

  if (!worker) {
    return { error: "NOT_FOUND" };
  }

  const skill = await prisma.workerSkill.create({
    data: {
      tenantId,
      workerId: id,
      skillName: data.skillName,
      proficiency: data.proficiency,
      certRequired: data.certRequired,
    },
  });

  return { data: skill };
};

export const deleteWorkerSkill = async (
  id: string,
  skillId: string,
  tenantId: string,
) => {
  const worker = await prisma.worker.findFirst({
    where: { id, tenantId, isActive: true },
  });

  if (!worker) {
    return { error: "NOT_FOUND" };
  }

  const result = await prisma.workerSkill.updateMany({
    where: { id: skillId, workerId: id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
