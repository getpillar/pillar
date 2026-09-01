import { prisma, Prisma } from "@pillar/database";

export const getWorkers = async (tenantId: string) => {
  const workers = await prisma.worker.findMany({
    where: { tenantId, isActive: true },
    include: {
      skills: { where: { deletedAt: null } },
    },
    orderBy: [{ createdAt: "desc" }],
    take: 50,
  });

  return { data: workers };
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

  return { data: worker };
};

export const createWorker = async (
  params: Prisma.WorkerUncheckedCreateInput & {
    hourlyRate?: number | string;
  },
) => {
  const { hourlyRate, ...prismaData } = params;
  const worker = await prisma.worker.create({
    data: prismaData as Prisma.WorkerUncheckedCreateInput,
  });

  return {
    data: {
      ...worker,
      hourlyRate: hourlyRate !== undefined ? Number(hourlyRate) : undefined,
    },
  };
};

export const updateWorker = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const { hourlyRate, ...prismaData } = data;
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
    data: {
      ...updated,
      hourlyRate: hourlyRate !== undefined ? Number(hourlyRate) : undefined,
    },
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
    where: { id, tenantId },
  });

  if (!worker) {
    return { error: "NOT_FOUND" };
  }

  const skill = await prisma.workerSkill.create({
    data: {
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
    where: { id, tenantId },
  });

  if (!worker) {
    return { error: "NOT_FOUND" };
  }

  await prisma.workerSkill.deleteMany({
    where: { id: skillId, workerId: id },
  });

  return { data: true };
};
