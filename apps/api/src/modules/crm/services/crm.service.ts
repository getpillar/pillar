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

  async getLeadById(tenantId: string, leadId: string) {
    return this.prisma.lead.findUniqueOrThrow({
      where: { id: leadId, tenantId },
      include: {
        activities: {
          include: {
            createdBy: {
              select: { id: true, name: true, avatarUrl: true },
            },
          },
          orderBy: { createdAt: "desc" },
        },
        siteVisits: true,
        bookings: {
          include: { unit: true },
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
      },
    });
  }

  async updateLead(tenantId: string, leadId: string, data: UpdateLeadInput) {
    return this.prisma.lead.update({
      where: { id: leadId, tenantId },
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
      // 1. Create the booking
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

      // 2. Update the unit status to booked
      await tx.unit.update({
        where: { id: data.unitId },
        data: { status: "booked" },
      });

      // 3. Update the lead status to booked
      await tx.lead.update({
        where: { id: data.leadId },
        data: { status: "booked" },
      });

      return booking;
    });
  }
}
