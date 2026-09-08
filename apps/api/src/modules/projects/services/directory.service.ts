import { prisma } from "@pillar/database";
import { logger } from "@/common/logger.js";

export const getProjectDirectory = async (
  projectId: string,
  tenantId: string,
  options?: {
    page?: number;
    limit?: number;
    type?: "all" | "project_contact" | "subcontractor" | "team_member";
  },
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });

  if (!project) {
    logger.warn(
      { projectId, tenantId },
      "Project not found when fetching directory",
    );
    return { error: "NOT_FOUND" };
  }

  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.min(100, Math.max(1, options?.limit ?? 50));
  const type = options?.type ?? "all";

  const fetchContacts = type === "all" || type === "project_contact";
  const fetchSubcontractors = type === "all" || type === "subcontractor";
  const fetchMembers = type === "all" || type === "team_member";

  const [projectContacts, subcontractors, members] = await Promise.all([
    fetchContacts
      ? prisma.projectContact.findMany({
          where: { projectId, tenantId, deletedAt: null },
          orderBy: { name: "asc" },
          take: 100,
        })
      : Promise.resolve([]),
    fetchSubcontractors
      ? prisma.subcontractor.findMany({
          where: { tenantId, isActive: true },
          orderBy: { companyName: "asc" },
          take: 100,
        })
      : Promise.resolve([]),
    fetchMembers
      ? prisma.tenantMembership.findMany({
          where: { tenantId },
          include: {
            user: {
              select: { id: true, name: true, email: true, phone: true },
            },
          },
          orderBy: { user: { name: "asc" } },
          take: 100,
        })
      : Promise.resolve([]),
  ]);

  const allDirectory = [
    ...projectContacts.map((c) => ({
      id: c.id,
      type: "project_contact",
      name: c.name,
      company: c.company,
      role: c.role,
      email: c.email,
      phone: c.phone,
      address: c.address,
      isPrimary: c.isPrimary,
      notes: c.notes,
    })),
    ...subcontractors.map((s) => ({
      id: s.id,
      type: "subcontractor",
      name: s.contactName || s.companyName,
      company: s.companyName,
      role: s.trade || "Subcontractor",
      email: s.email,
      phone: s.phone,
      address: s.address,
      isPrimary: false,
      notes: s.notes,
    })),
    ...members.map((m) => ({
      id: m.userId,
      type: "team_member",
      name: m.user.name,
      company: "Internal",
      role: m.role,
      email: m.user.email,
      phone: m.user.phone,
      address: null,
      isPrimary: false,
      notes: null,
    })),
  ];

  const total = allDirectory.length;
  const skip = (page - 1) * limit;
  const paginatedDirectory = allDirectory.slice(skip, skip + limit);

  return {
    data: paginatedDirectory,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getProjectMembers = async (
  projectId: string,
  tenantId: string,
  options?: { page?: number; limit?: number },
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
    select: { id: true },
  });

  if (!project) {
    logger.warn(
      { projectId, tenantId },
      "Project not found when fetching members",
    );
    return { error: "NOT_FOUND" as const };
  }

  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.min(100, Math.max(1, options?.limit ?? 50));
  const skip = (page - 1) * limit;

  const where = { tenantId };

  const [members, total] = await Promise.all([
    prisma.tenantMembership.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: { user: { name: "asc" } },
      skip,
      take: limit,
    }),
    prisma.tenantMembership.count({ where }),
  ]);

  return {
    data: {
      items: members.map((m) => ({
        id: m.id,
        userId: m.userId,
        role: m.role,
        joinedAt: m.joinedAt,
        user: m.user,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  };
};

export const createProjectContact = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  name: string;
  company?: string | null;
  role: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  notes?: string | null;
  isPrimary?: boolean;
}) => {
  const { tenantId, userId, ...data } = params;

  const project = await prisma.project.findFirst({
    where: { id: data.projectId, tenantId },
  });

  if (!project) {
    logger.warn(
      { projectId: data.projectId, tenantId },
      "Project not found when creating project contact",
    );
    return { error: "NOT_FOUND" };
  }

  const contact = await prisma.projectContact.create({
    data: {
      ...data,
      tenantId,
      createdBy: userId,
    },
  });

  logger.info(
    { contactId: contact.id, projectId: data.projectId },
    "Project contact created",
  );
  return { data: contact };
};

export const updateProjectContact = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const existing = await prisma.projectContact.findFirst({
    where: { id, tenantId },
  });

  if (!existing) {
    logger.warn(
      { contactId: id, tenantId },
      "Project contact not found when updating",
    );
    return { error: "NOT_FOUND" };
  }

  const contact = await prisma.projectContact.update({
    where: { id },
    data,
  });

  logger.info({ contactId: id }, "Project contact updated");
  return { data: contact };
};

export const deleteProjectContact = async (id: string, tenantId: string) => {
  const result = await prisma.projectContact.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    logger.warn(
      { contactId: id, tenantId },
      "Project contact not found when deleting",
    );
    return { error: "NOT_FOUND" };
  }

  logger.info({ contactId: id }, "Project contact deleted");
  return { data: true };
};
