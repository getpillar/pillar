import { prisma } from "@pillar/database";
import { logger } from "@/common/logger.js";

export const getProjectDirectory = async (
  projectId: string,
  tenantId: string,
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

  const projectContacts = await prisma.projectContact.findMany({
    where: { projectId, tenantId },
    orderBy: { name: "asc" },
    take: 50,
  });

  const subcontractors = await prisma.subcontractor.findMany({
    where: { tenantId, isActive: true },
    orderBy: { companyName: "asc" },
    take: 50,
  });

  const members = await prisma.tenantMembership.findMany({
    where: { tenantId },
    include: {
      user: { select: { id: true, name: true, email: true, phone: true } },
    },
    orderBy: { user: { name: "asc" } },
    take: 50,
  });

  const directory = [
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

  return { data: directory };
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
  const existing = await prisma.projectContact.findFirst({
    where: { id, tenantId },
  });

  if (!existing) {
    logger.warn(
      { contactId: id, tenantId },
      "Project contact not found when deleting",
    );
    return { error: "NOT_FOUND" };
  }

  await prisma.projectContact.delete({
    where: { id },
  });

  logger.info({ contactId: id }, "Project contact deleted");
  return { data: true };
};
