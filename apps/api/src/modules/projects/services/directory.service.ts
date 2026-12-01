import { prisma, type Prisma } from "@pillar/database";
import { PROJECT_MEMBER_ROLES } from "@pillar/shared";
import { logger } from "@/common/logger.js";
import { invalidateProjectAccessCache } from "@/plugins/rbac.plugin.js";
import {
  buildPaginationMeta,
  findActiveProject,
  normalizePagination,
} from "@/modules/projects/services/projects.util.js";

const VALID_MEMBER_ROLES = new Set<string>(PROJECT_MEMBER_ROLES);

function computeBucketSlice(
  bucketStart: number,
  bucketTotal: number,
  globalSkip: number,
  globalLimit: number,
): { skip: number; take: number } {
  const bucketSkip = Math.max(0, globalSkip - bucketStart);
  const remainingLimit = Math.max(
    0,
    globalSkip + globalLimit - (bucketStart + bucketSkip),
  );
  const bucketTake = Math.max(
    0,
    Math.min(bucketTotal - bucketSkip, remainingLimit),
  );
  return { skip: bucketSkip, take: bucketTake };
}

export const getProjectDirectory = async (
  projectId: string,
  tenantId: string,
  options?: {
    page?: number;
    limit?: number;
    type?: "all" | "project_contact" | "subcontractor" | "team_member";
    search?: string;
  },
) => {
  const project = await findActiveProject(projectId, tenantId);

  if (!project) {
    logger.warn(
      { projectId, tenantId },
      "Project not found when fetching directory",
    );
    return { error: "NOT_FOUND" as const };
  }

  const { page, limit, skip } = normalizePagination(options, { limit: 50 });
  const type = options?.type ?? "all";
  const search = options?.search?.trim();
  const normalizedSearch = search?.toLowerCase();

  const fetchContacts = type === "all" || type === "project_contact";
  const fetchSubcontractors = type === "all" || type === "subcontractor";
  const fetchMembers = type === "all" || type === "team_member";

  const contactWhere: Prisma.ProjectContactWhereInput = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { company: { contains: search, mode: "insensitive" } },
            { role: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const subcontractorWhere: Prisma.SubcontractorWhereInput = {
    tenantId,
    isActive: true,
    deletedAt: null,
    ...(search
      ? {
          OR: [
            { contactName: { contains: search, mode: "insensitive" } },
            { companyName: { contains: search, mode: "insensitive" } },
            { trade: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
            ...(normalizedSearch && "subcontractor".includes(normalizedSearch)
              ? [{ trade: null }]
              : []),
          ],
        }
      : {}),
  };

  const memberWhere: Prisma.ProjectMemberWhereInput = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(search && normalizedSearch && !"internal".includes(normalizedSearch)
      ? {
          OR: [
            { role: { contains: search, mode: "insensitive" } },
            { user: { name: { contains: search, mode: "insensitive" } } },
            { user: { email: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [contactsTotal, subsTotal, membersTotal] = await Promise.all([
    fetchContacts
      ? prisma.projectContact.count({ where: contactWhere })
      : Promise.resolve(0),
    fetchSubcontractors
      ? prisma.subcontractor.count({ where: subcontractorWhere })
      : Promise.resolve(0),
    fetchMembers
      ? prisma.projectMember.count({ where: memberWhere })
      : Promise.resolve(0),
  ]);

  const total = contactsTotal + subsTotal + membersTotal;
  const contactSlice = computeBucketSlice(0, contactsTotal, skip, limit);
  const subSlice = computeBucketSlice(contactsTotal, subsTotal, skip, limit);
  const memberSlice = computeBucketSlice(
    contactsTotal + subsTotal,
    membersTotal,
    skip,
    limit,
  );

  const [projectContacts, subcontractors, members] = await Promise.all([
    fetchContacts && contactSlice.take > 0
      ? prisma.projectContact.findMany({
          where: contactWhere,
          orderBy: { name: "asc" },
          skip: contactSlice.skip,
          take: contactSlice.take,
        })
      : Promise.resolve([]),
    fetchSubcontractors && subSlice.take > 0
      ? prisma.subcontractor.findMany({
          where: subcontractorWhere,
          orderBy: { companyName: "asc" },
          skip: subSlice.skip,
          take: subSlice.take,
        })
      : Promise.resolve([]),
    fetchMembers && memberSlice.take > 0
      ? prisma.projectMember.findMany({
          where: memberWhere,
          include: {
            user: {
              select: { id: true, name: true, email: true, phone: true },
            },
          },
          orderBy: { user: { name: "asc" } },
          skip: memberSlice.skip,
          take: memberSlice.take,
        })
      : Promise.resolve([]),
  ]);

  const paginatedDirectory = [
    ...projectContacts.map((c) => ({
      id: c.id,
      type: "project_contact" as const,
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
      type: "subcontractor" as const,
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
      type: "team_member" as const,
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

  return {
    data: paginatedDirectory,
    pagination: buildPaginationMeta(page, limit, total),
  };
};

export const getProjectMembers = async (
  projectId: string,
  tenantId: string,
  options?: { page?: number; limit?: number },
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true, createdBy: true },
  });

  if (!project) {
    logger.warn(
      { projectId, tenantId },
      "Project not found when fetching members",
    );
    return { error: "NOT_FOUND" as const };
  }

  const { page, limit, skip } = normalizePagination(options, { limit: 50 });

  const where = { projectId, tenantId, deletedAt: null };

  let [members, total] = await Promise.all([
    prisma.projectMember.findMany({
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
    prisma.projectMember.count({ where }),
  ]);

  if (total === 0 && project.createdBy) {
    const creatorUser = await prisma.user.findUnique({
      where: { id: project.createdBy },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        avatarUrl: true,
      },
    });

    if (creatorUser) {
      const creatorMember = await prisma.projectMember.upsert({
        where: {
          projectId_userId: {
            projectId,
            userId: project.createdBy,
          },
        },
        create: {
          tenantId,
          projectId,
          userId: project.createdBy,
          role: "lead",
        },
        update: { deletedAt: null },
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
      });
      members = [creatorMember];
      total = 1;
    }
  }

  return {
    data: {
      items: members.map((m) => ({
        id: m.id,
        userId: m.userId,
        role: m.role,
        joinedAt: m.createdAt,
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

export const addProjectMember = async (params: {
  tenantId: string;
  projectId: string;
  userId: string;
  role?: string;
}) => {
  const { tenantId, projectId, userId, role = "member" } = params;

  if (!VALID_MEMBER_ROLES.has(role)) {
    return {
      error: "BAD_REQUEST" as const,
      message: `Invalid member role. Must be one of: ${PROJECT_MEMBER_ROLES.join(", ")}`,
    };
  }

  const project = await findActiveProject(projectId, tenantId);

  if (!project) {
    return { error: "NOT_FOUND" as const, message: "Project not found" };
  }

  // Ensure user is in the tenant
  const tenantMembership = await prisma.tenantMembership.findUnique({
    where: {
      tenantId_userId: {
        tenantId,
        userId,
      },
    },
  });

  if (!tenantMembership) {
    return {
      error: "BAD_REQUEST" as const,
      message: "User must be a member of the tenant to join a project",
    };
  }

  const member = await prisma.projectMember.upsert({
    where: {
      projectId_userId: {
        projectId,
        userId,
      },
    },
    create: {
      tenantId,
      projectId,
      userId,
      role,
    },
    update: {
      role,
      deletedAt: null,
    },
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
  });

  // Invalidate project access cache
  await invalidateProjectAccessCache(tenantId, projectId, userId);

  return { data: member };
};

export const removeProjectMember = async (params: {
  tenantId: string;
  projectId: string;
  userId: string;
}) => {
  const { tenantId, projectId, userId } = params;

  const project = await findActiveProject(projectId, tenantId);
  if (!project) {
    return { error: "NOT_FOUND" as const, message: "Project not found" };
  }

  const existing = await prisma.projectMember.findFirst({
    where: { projectId, tenantId, userId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const, message: "Project member not found" };
  }

  if (existing.role === "lead") {
    const otherLeadCount = await prisma.projectMember.count({
      where: {
        projectId,
        tenantId,
        role: "lead",
        deletedAt: null,
        userId: { not: userId },
      },
    });
    if (otherLeadCount === 0) {
      return {
        error: "BAD_REQUEST" as const,
        message: "Cannot remove the last project lead",
      };
    }
  }

  await prisma.projectMember.updateMany({
    where: { id: existing.id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  // Invalidate project access cache
  await invalidateProjectAccessCache(tenantId, projectId, userId);

  return { data: true };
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

  const project = await findActiveProject(data.projectId, tenantId);

  if (!project) {
    logger.warn(
      { projectId: data.projectId, tenantId },
      "Project not found when creating project contact",
    );
    return { error: "NOT_FOUND" as const };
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

export const getProjectContactById = async (id: string, tenantId: string) => {
  const contact = await prisma.projectContact.findFirst({
    where: { id, tenantId, deletedAt: null },
    select: { id: true, projectId: true },
  });

  if (!contact) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: contact };
};

export const updateProjectContact = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const result = await prisma.projectContact.updateMany({
    where: { id, tenantId, deletedAt: null },
    data,
  });

  if (result.count === 0) {
    logger.warn(
      { contactId: id, tenantId },
      "Project contact not found when updating",
    );
    return { error: "NOT_FOUND" as const };
  }

  const contact = await prisma.projectContact.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  logger.info({ contactId: id }, "Project contact updated");
  return { data: contact };
};

export const deleteProjectContact = async (id: string, tenantId: string) => {
  const result = await prisma.projectContact.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    logger.warn(
      { contactId: id, tenantId },
      "Project contact not found when deleting",
    );
    return { error: "NOT_FOUND" as const };
  }

  logger.info({ contactId: id }, "Project contact deleted");
  return { data: true };
};
