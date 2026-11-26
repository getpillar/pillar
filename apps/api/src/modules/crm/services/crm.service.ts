import { runInTransaction, PrismaClient, Prisma } from "@pillar/database";
import {
  CreateLeadInput,
  UpdateLeadInput,
  CreateBookingInput,
  CreateLeadActivityInput,
  CreateSiteVisitInput,
  SiteVisitFilterQuery,
} from "@pillar/shared";

export class CrmService {
  constructor(private prisma: PrismaClient) {}

  // LEADS

  async createLead(tenantId: string, data: CreateLeadInput) {
    if (data.projectId) {
      const project = await this.prisma.project.findFirst({
        where: { id: data.projectId, tenantId, deletedAt: null },
        select: { id: true },
      });
      if (!project) {
        return { error: "PROJECT_NOT_FOUND" as const };
      }
    }

    const lead = await this.prisma.lead.create({
      data: {
        ...data,
        tenantId,
      },
      include: {
        assignedTo: { select: { id: true, name: true, avatarUrl: true } },
      },
    });
    return { data: lead, ...lead };
  }

  async getLeads(
    tenantId: string,
    filters?: {
      page?: number;
      limit?: number;
      status?: string;
      projectId?: string;
      search?: string;
      assignedToId?: string;
      source?: string;
    },
  ) {
    const page = Math.max(1, filters?.page ?? 1);
    const limit = Math.min(100, Math.max(1, filters?.limit ?? 50));
    const skip = (page - 1) * limit;

    const where: Prisma.LeadWhereInput = { tenantId, deletedAt: null };
    if (filters?.status) where.status = filters.status;
    if (filters?.projectId) where.projectId = filters.projectId;
    if (filters?.assignedToId) where.assignedToId = filters.assignedToId;
    if (filters?.source) where.source = filters.source;
    if (filters?.search) {
      const search = filters.search.trim();
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
        { notes: { contains: search, mode: "insensitive" } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        include: {
          assignedTo: {
            select: {
              id: true,
              name: true,
              avatarUrl: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.lead.count({ where }),
    ]);

    const pagination = {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };

    return {
      data: {
        items,
        pagination,
      },
      items,
      pagination,
    };
  }

  async getLeadById(
    tenantId: string,
    leadId: string,
    options?: { activityPage?: number; activityLimit?: number },
  ) {
    const activityLimit = Math.min(
      100,
      Math.max(1, options?.activityLimit ?? 50),
    );
    const activityPage = Math.max(1, options?.activityPage ?? 1);
    const skip = (activityPage - 1) * activityLimit;

    const lead = await this.prisma.lead.findFirst({
      where: { id: leadId, tenantId, deletedAt: null },
      include: {
        activities: {
          include: {
            createdBy: {
              select: { id: true, name: true, avatarUrl: true },
            },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: activityLimit,
        },
        siteVisits: {
          where: { deletedAt: null },
          include: {
            assignedTo: {
              select: { id: true, name: true, avatarUrl: true },
            },
          },
          take: 50,
        },
        bookings: {
          include: { unit: true },
          take: 50,
        },
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            avatarUrl: true,
          },
        },
        _count: {
          select: {
            activities: true,
            siteVisits: true,
            bookings: true,
          },
        },
      },
    });

    if (!lead) {
      return { error: "NOT_FOUND" as const };
    }

    return { data: lead, ...lead };
  }

  async getLeadActivities(
    tenantId: string,
    leadId: string,
    options?: { page?: number; limit?: number },
  ) {
    const lead = await this.prisma.lead.findFirst({
      where: { id: leadId, tenantId, deletedAt: null },
      select: { id: true },
    });

    if (!lead) {
      return { error: "NOT_FOUND" as const };
    }

    const page = Math.max(1, options?.page ?? 1);
    const limit = Math.min(100, Math.max(1, options?.limit ?? 50));
    const skip = (page - 1) * limit;

    const where: Prisma.LeadActivityWhereInput = {
      leadId,
      tenantId,
    };

    const [items, total] = await Promise.all([
      this.prisma.leadActivity.findMany({
        where,
        include: {
          createdBy: {
            select: { id: true, name: true, avatarUrl: true },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.leadActivity.count({ where }),
    ]);

    const pagination = {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };

    return {
      data: {
        items,
        pagination,
      },
      items,
      pagination,
    };
  }

  async updateLead(tenantId: string, leadId: string, data: UpdateLeadInput) {
    const existing = await this.prisma.lead.findFirst({
      where: { id: leadId, tenantId, deletedAt: null },
    });

    if (!existing) {
      return { error: "NOT_FOUND" as const };
    }

    const updated = await this.prisma.lead.update({
      where: { id: leadId, tenantId },
      data,
    });

    return { data: updated, ...updated };
  }

  async deleteLead(tenantId: string, leadId: string) {
    const existing = await this.prisma.lead.findFirst({
      where: { id: leadId, tenantId, deletedAt: null },
    });

    if (!existing) {
      return { error: "NOT_FOUND" as const };
    }

    const updated = await this.prisma.lead.update({
      where: { id: leadId, tenantId },
      data: { deletedAt: new Date() },
    });

    return { data: updated, ...updated };
  }

  // ACTIVITIES

  async createLeadActivity(
    tenantId: string,
    leadId: string,
    userId: string,
    data: CreateLeadActivityInput,
  ) {
    const lead = await this.prisma.lead.findFirst({
      where: { id: leadId, tenantId, deletedAt: null },
    });

    if (!lead) {
      return { error: "NOT_FOUND" as const };
    }

    const activity = await this.prisma.leadActivity.create({
      data: {
        tenantId,
        leadId,
        createdById: userId,
        type: data.type,
        summary: data.summary,
      },
    });

    return { data: activity, ...activity };
  }

  async deleteLeadActivity(
    tenantId: string,
    leadId: string,
    activityId: string,
  ) {
    const lead = await this.prisma.lead.findFirst({
      where: { id: leadId, tenantId, deletedAt: null },
    });

    if (!lead) {
      return { error: "LEAD_NOT_FOUND" as const };
    }

    const activity = await this.prisma.leadActivity.findFirst({
      where: { id: activityId, leadId, tenantId },
    });

    if (!activity) {
      return { error: "NOT_FOUND" as const };
    }

    await this.prisma.leadActivity.deleteMany({
      where: { id: activityId, leadId, tenantId },
    });

    return { data: { success: true, id: activityId } };
  }

  // SITE VISITS

  async createSiteVisit(
    tenantId: string,
    leadId: string,
    data: CreateSiteVisitInput,
  ) {
    const lead = await this.prisma.lead.findFirst({
      where: { id: leadId, tenantId, deletedAt: null },
    });

    if (!lead) {
      return { error: "LEAD_NOT_FOUND" as const };
    }

    const assignedUser = await this.prisma.user.findFirst({
      where: { id: data.assignedToId },
    });

    if (!assignedUser) {
      return { error: "USER_NOT_FOUND" as const };
    }

    const siteVisit = await this.prisma.siteVisit.create({
      data: {
        tenantId,
        leadId,
        scheduledAt: new Date(data.scheduledAt),
        assignedToId: data.assignedToId,
        unitIds: data.unitIds ?? [],
        feedback: data.feedback,
        status: "scheduled",
      },
      include: {
        assignedTo: {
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

    return { data: siteVisit, ...siteVisit };
  }

  async getLeadSiteVisits(
    tenantId: string,
    leadId: string,
    query?: SiteVisitFilterQuery,
  ) {
    const lead = await this.prisma.lead.findFirst({
      where: { id: leadId, tenantId, deletedAt: null },
      select: { id: true },
    });

    if (!lead) {
      return { error: "LEAD_NOT_FOUND" as const };
    }

    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 50));
    const skip = (page - 1) * limit;

    const where: Prisma.SiteVisitWhereInput = {
      leadId,
      tenantId,
      deletedAt: null,
      ...(query?.status ? { status: query.status } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.siteVisit.findMany({
        where,
        include: {
          assignedTo: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              avatarUrl: true,
            },
          },
        },
        orderBy: { scheduledAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.siteVisit.count({ where }),
    ]);

    const pagination = {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };

    return {
      data: {
        items,
        pagination,
      },
      items,
      pagination,
    };
  }

  // BOOKINGS (Conversion)

  async createBooking(tenantId: string, data: CreateBookingInput) {
    return runInTransaction(async (tx) => {
      // 1. Verify Lead belongs to this tenant and is not deleted
      const lead = await tx.lead.findFirst({
        where: { id: data.leadId, tenantId, deletedAt: null },
      });
      if (!lead) {
        return { error: "LEAD_NOT_FOUND" as const };
      }

      // 2. Verify Unit belongs to this tenant and is not deleted
      const unit = await tx.unit.findFirst({
        where: { id: data.unitId, tenantId, deletedAt: null },
      });
      if (!unit) {
        return { error: "UNIT_NOT_FOUND" as const };
      }

      // 3. Verify Unit availability
      if (unit.status !== "available") {
        return {
          error: "UNIT_NOT_AVAILABLE" as const,
          message: `Unit is not available for booking (current status: ${unit.status})`,
        };
      }

      // 4. Atomically update unit status to booked with tenantId scoping
      const unitUpdateResult = await tx.unit.updateMany({
        where: {
          id: data.unitId,
          tenantId,
          status: "available",
          deletedAt: null,
        },
        data: { status: "booked" },
      });
      if (unitUpdateResult.count === 0) {
        return { error: "CONFLICT" as const };
      }

      // 5. Atomically update lead status to booked with tenantId scoping
      const leadUpdateResult = await tx.lead.updateMany({
        where: {
          id: data.leadId,
          tenantId,
          deletedAt: null,
        },
        data: { status: "booked" },
      });
      if (leadUpdateResult.count === 0) {
        return { error: "LEAD_NOT_FOUND" as const };
      }

      // 6. Create the booking with tenantId scoping
      const booking = await tx.booking.create({
        data: {
          tenantId,
          leadId: data.leadId,
          unitId: data.unitId,
          agreementValue: data.agreementValue,
          bookingAmount: data.bookingAmount,
          status: "booked",
        },
      });

      return { data: booking, ...booking };
    });
  }

  async getBookings(
    tenantId: string,
    filters?: {
      page?: number;
      limit?: number;
      status?: string;
      projectId?: string;
      leadId?: string;
      unitId?: string;
      search?: string;
    },
  ) {
    const page = Math.max(1, filters?.page ?? 1);
    const limit = Math.min(100, Math.max(1, filters?.limit ?? 50));
    const skip = (page - 1) * limit;

    const where: Prisma.BookingWhereInput = { tenantId, deletedAt: null };
    if (filters?.status) where.status = filters.status;
    if (filters?.leadId) where.leadId = filters.leadId;
    if (filters?.unitId) where.unitId = filters.unitId;

    const conditions: Prisma.BookingWhereInput[] = [];

    if (filters?.projectId) {
      conditions.push({
        OR: [
          { lead: { projectId: filters.projectId } },
          { unit: { floor: { tower: { projectId: filters.projectId } } } },
        ],
      });
    }

    if (filters?.search) {
      const search = filters.search.trim();
      conditions.push({
        OR: [
          { lead: { name: { contains: search, mode: "insensitive" } } },
          { lead: { email: { contains: search, mode: "insensitive" } } },
          { lead: { phone: { contains: search, mode: "insensitive" } } },
          { unit: { unitNumber: { contains: search, mode: "insensitive" } } },
        ],
      });
    }

    if (conditions.length > 0) {
      where.AND = conditions;
    }

    const [items, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        include: {
          lead: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              status: true,
            },
          },
          unit: {
            select: {
              id: true,
              unitNumber: true,
              unitType: true,
              status: true,
              carpetArea: true,
              floor: {
                select: {
                  id: true,
                  floorNumber: true,
                  tower: {
                    select: {
                      id: true,
                      name: true,
                      projectId: true,
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.booking.count({ where }),
    ]);

    const pagination = {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };

    return {
      data: {
        items,
        pagination,
      },
      items,
      pagination,
    };
  }

  async getBookingById(tenantId: string, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, tenantId, deletedAt: null },
      include: {
        lead: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            status: true,
            budget: true,
            source: true,
          },
        },
        unit: {
          include: {
            floor: {
              include: {
                tower: {
                  select: {
                    id: true,
                    name: true,
                    projectId: true,
                    project: {
                      select: {
                        id: true,
                        name: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        customerBooking: true,
      },
    });

    if (!booking) {
      return { error: "NOT_FOUND" as const };
    }

    return { data: booking, ...booking };
  }
}
