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
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async getLeads(
    tenantId: string,
    filters?: { status?: string; projectId?: string },
  ) {
    const where: Prisma.LeadWhereInput = { tenantId, deletedAt: null };
    if (filters?.status) where.status = filters.status;
    if (filters?.projectId) where.projectId = filters.projectId;

    return this.prisma.lead.findMany({
      where,
      include: {
        assignedTo: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async getLeadById(tenantId: string, leadId: string) {
    return this.prisma.lead.findUniqueOrThrow({
      where: { id: leadId, tenantId },
      include: {
        activities: {
          include: {
            createdBy: {
              select: { id: true, firstName: true, lastName: true },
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
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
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
