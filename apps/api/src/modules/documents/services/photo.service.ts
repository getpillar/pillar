import { prisma } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import type { UpdatePhotoInput, GetPhotosByDateQuery } from "@pillar/shared";

export const getPhotos = async (params: {
  projectId: string;
  tenantId: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  page?: number | string;
  limit?: number | string;
}) => {
  const {
    projectId,
    tenantId,
    category,
    startDate,
    endDate,
    page = 1,
    limit = 50,
  } = params;

  const pageNum = typeof page === "string" ? parseInt(page, 10) : page;
  const limitNum = typeof limit === "string" ? parseInt(limit, 10) : limit;
  const safePage = Number.isNaN(pageNum) || pageNum < 1 ? 1 : pageNum;
  const safeLimit =
    Number.isNaN(limitNum) || limitNum < 1 ? 50 : Math.min(limitNum, 100);

  const where = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(category && { category }),
    ...(startDate &&
      endDate && {
        takenAt: { gte: new Date(startDate), lte: new Date(endDate) },
      }),
  };

  const [photos, total] = await Promise.all([
    prisma.photo.findMany({
      where,
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
      orderBy: { takenAt: "desc" },
      include: {
        uploader: { select: { id: true, name: true } },
        dailyReport: { select: { id: true, reportDate: true } },
      },
    }),
    prisma.photo.count({ where }),
  ]);

  return {
    data: {
      items: photos,
      meta: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.ceil(total / safeLimit),
      },
    },
  };
};

export const getPhotosByDate = async (
  projectId: string,
  tenantId: string,
  options?: GetPhotosByDateQuery,
) => {
  const limit = options?.limit ?? 500;
  const where: Prisma.PhotoWhereInput = {
    projectId,
    tenantId,
    deletedAt: null,
  };

  if (options?.startDate || options?.endDate) {
    where.takenAt = {};
    if (options?.startDate) {
      where.takenAt.gte = new Date(options.startDate);
    }
    if (options?.endDate) {
      where.takenAt.lte = new Date(options.endDate);
    }
  }

  const photos = await prisma.photo.findMany({
    where,
    orderBy: { takenAt: "desc" },
    take: limit,
    select: {
      id: true,
      url: true,
      thumbnailUrl: true,
      caption: true,
      category: true,
      takenAt: true,
    },
  });

  const byDate: Record<string, typeof photos> = {};
  photos.forEach((photo) => {
    const dateKey = photo.takenAt.toISOString().split("T")[0] ?? "";
    let datePhotos = byDate[dateKey];
    if (!datePhotos) {
      datePhotos = [];
      byDate[dateKey] = datePhotos;
    }
    datePhotos.push(photo);
  });

  return {
    data: Object.entries(byDate).map(([date, photos]) => ({
      date,
      photos,
      count: photos.length,
    })),
  };
};

export const getPhotoById = async (id: string, tenantId: string) => {
  const photo = await prisma.photo.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      project: { select: { id: true, name: true } },
      uploader: { select: { id: true, name: true } },
      dailyReport: { select: { id: true, reportDate: true } },
    },
  });

  if (!photo) {
    return { error: "NOT_FOUND" };
  }

  return { data: photo };
};

export const uploadPhoto = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  reportId?: string;
  url: string;
  thumbnailUrl?: string;
  caption?: string;
  category?: string;
  location?: string;
  takenAt?: string;
}) => {
  const { tenantId, userId, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId, deletedAt: null },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const photo = await prisma.photo.create({
    data: {
      ...body,
      tenantId,
      uploadedBy: userId,
      takenAt: body.takenAt ? new Date(body.takenAt) : new Date(),
    },
  });

  return { data: photo };
};

export const bulkUploadPhotos = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  photos: Array<{ url: string; caption?: string; category?: string }>;
}) => {
  const { tenantId, userId, projectId, photos } = params;

  if (!Array.isArray(photos) || photos.length === 0) {
    return { error: "INVALID_INPUT" };
  }

  if (photos.length > 50) {
    return { error: "TOO_MANY" };
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const created = await prisma.photo.createMany({
    data: photos.map((p) => ({
      projectId,
      tenantId,
      url: p.url,
      caption: p.caption,
      category: p.category,
      uploadedBy: userId,
      takenAt: new Date(),
    })),
  });

  return { data: { count: created.count } };
};

export const updatePhoto = async (
  id: string,
  tenantId: string,
  data: UpdatePhotoInput,
) => {
  const updateData: Prisma.PhotoUpdateManyMutationInput = {};
  if (data.caption !== undefined) updateData.caption = data.caption;
  if (data.category !== undefined) updateData.category = data.category;
  if (data.location !== undefined) updateData.location = data.location;
  if (data.annotations !== undefined) {
    updateData.annotations =
      data.annotations as unknown as Prisma.InputJsonValue;
  }

  const result = await prisma.photo.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.photo.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  return { data: updated };
};

export const deletePhoto = async (id: string, tenantId: string) => {
  const result = await prisma.photo.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: true };
};

export const getPhotoStats = async (projectId: string, tenantId: string) => {
  const [total, byCategory] = await Promise.all([
    prisma.photo.count({ where: { projectId, tenantId, deletedAt: null } }),
    prisma.photo.groupBy({
      by: ["category"],
      where: { projectId, tenantId, deletedAt: null },
      _count: true,
    }),
  ]);

  return {
    data: {
      total,
      byCategory: byCategory.map((c) => ({
        category: c.category || "general",
        count: c._count,
      })),
    },
  };
};
