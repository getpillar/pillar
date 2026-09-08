import { runInTransaction, PrismaClient, Prisma } from "@pillar/database";
import {
  CreateLeadInput,
  UpdateLeadInput,
  CreateBookingInput,
  CreateLeadActivityInput,
} from "@pillar/shared";

export class CrmService {
  constructor(private prisma: PrismaClient) {}

  // LEADS

  async createLead(tenantId: string, data: CreateLeadInput) {
    return this.prisma.lead.create({
      data: {
        ...data,
        tenantId,
      },
      include: {
        assignedTo: { select: { id: true, name: true, avatarUrl: true } },
      },
    });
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

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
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
      const err = new Error("Lead not found");
      (err as unknown as { statusCode: number; code: string }).statusCode = 404;
      (err as unknown as { statusCode: number; code: string }).code =
        "NOT_FOUND";
      throw err;
    }

    return lead;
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
      const err = new Error("Lead not found");
      (err as unknown as { statusCode: number; code: string }).statusCode = 404;
      (err as unknown as { statusCode: number; code: string }).code =
        "NOT_FOUND";
      throw err;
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

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async updateLead(tenantId: string, leadId: string, data: UpdateLeadInput) {
    const existing = await this.prisma.lead.findFirst({
      where: { id: leadId, tenantId, deletedAt: null },
    });

    if (!existing) {
      const err = new Error("Lead not found");
      (err as unknown as { statusCode: number; code: string }).statusCode = 404;
      (err as unknown as { statusCode: number; code: string }).code =
        "NOT_FOUND";
      throw err;
    }

    return this.prisma.lead.update({
      where: { id: leadId },
      data,
    });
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
      const err = new Error("Lead not found");
      (err as unknown as { statusCode: number; code: string }).statusCode = 404;
      (err as unknown as { statusCode: number; code: string }).code =
        "NOT_FOUND";
      throw err;
    }

    return this.prisma.leadActivity.create({
      data: {
        tenantId,
        leadId,
        createdById: userId,
        type: data.type,
        summary: data.summary,
      },
    });
  }

  // BOOKINGS (Conversion)

  async createBooking(tenantId: string, data: CreateBookingInput) {
    return runInTransaction(async (tx) => {
      // 1. Verify Lead belongs to this tenant and is not deleted
      const lead = await tx.lead.findFirst({
        where: { id: data.leadId, tenantId, deletedAt: null },
      });
      if (!lead) {
        const err = new Error("Lead not found");
        (err as unknown as { statusCode: number; code: string }).statusCode =
          404;
        (err as unknown as { statusCode: number; code: string }).code =
          "NOT_FOUND";
        throw err;
      }

      // 2. Verify Unit belongs to this tenant and is not deleted
      const unit = await tx.unit.findFirst({
        where: { id: data.unitId, tenantId, deletedAt: null },
      });
      if (!unit) {
        const err = new Error("Unit not found");
        (err as unknown as { statusCode: number; code: string }).statusCode =
          404;
        (err as unknown as { statusCode: number; code: string }).code =
          "NOT_FOUND";
        throw err;
      }

      // 3. Verify Unit availability
      if (unit.status !== "available") {
        const err = new Error(
          `Unit is not available for booking (current status: ${unit.status})`,
        );
        (err as unknown as { statusCode: number; code: string }).statusCode =
          400;
        (err as unknown as { statusCode: number; code: string }).code =
          "UNIT_NOT_AVAILABLE";
        throw err;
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
        const err = new Error("Unit is no longer available for booking");
        (err as unknown as { statusCode: number; code: string }).statusCode =
          409;
        (err as unknown as { statusCode: number; code: string }).code =
          "CONFLICT";
        throw err;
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
        const err = new Error("Lead not found");
        (err as unknown as { statusCode: number; code: string }).statusCode =
          404;
        (err as unknown as { statusCode: number; code: string }).code =
          "NOT_FOUND";
        throw err;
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

      return booking;
    });
  }
}
