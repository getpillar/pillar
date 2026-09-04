import { prisma } from "@pillar/database";

export const getResourceBookings = async (
  projectId: string,
  tenantId: string,
) => {
  const bookings = await prisma.resourceBooking.findMany({
    where: { projectId, tenantId, deletedAt: null },
    include: {
      requestedBy: { select: { id: true, name: true } },
      subcontractor: { select: { id: true, companyName: true } },
    },
    orderBy: { startTime: "asc" },
    take: 50,
  });

  return { data: bookings };
};

export const createResourceBooking = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  resourceType: string;
  title: string;
  description?: string;
  startTime: string;
  endTime: string;
  subcontractorId?: string;
}) => {
  const { tenantId, userId, projectId, startTime, endTime, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const booking = await prisma.resourceBooking.create({
    data: {
      tenantId,
      projectId,
      ...body,
      startTime: new Date(startTime),
      endTime: new Date(endTime),
      status: "pending",
      requestedById: userId,
    },
    include: {
      requestedBy: { select: { id: true, name: true } },
      subcontractor: { select: { id: true, companyName: true } },
    },
  });

  return { data: booking };
};

export const updateResourceBooking = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = {};
  if (data.resourceType !== undefined)
    updateData.resourceType = data.resourceType;
  if (data.title !== undefined) updateData.title = data.title;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.subcontractorId !== undefined)
    updateData.subcontractorId = data.subcontractorId;
  if (data.startTime !== undefined)
    updateData.startTime = new Date(data.startTime as string);
  if (data.endTime !== undefined)
    updateData.endTime = new Date(data.endTime as string);

  const result = await prisma.resourceBooking.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.resourceBooking.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      requestedBy: { select: { id: true, name: true } },
      subcontractor: { select: { id: true, companyName: true } },
    },
  });

  return { data: updated };
};

export const deleteResourceBooking = async (id: string, tenantId: string) => {
  const result = await prisma.resourceBooking.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
