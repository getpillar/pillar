import { prisma } from "@pillar/database";
import type {
  CreateCustomerTicketInput,
  ReplyCustomerTicketInput,
  CloseCustomerTicketInput,
  CustomerTicketQueryInput,
  CreateWarrantyClaimInput,
  CustomerWarrantyClaimQueryInput,
} from "@pillar/shared";

export const getCustomerTickets = async (
  tenantId: string,
  customerAccountId: string,
  query: CustomerTicketQueryInput = {},
) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(Math.max(1, Number(query.limit) || 20), 100);
  const skip = (page - 1) * limit;

  const where = {
    tenantId,
    customerAccountId,
    ...(query.status && { status: query.status }),
    ...(query.category && { category: query.category }),
  };

  const [tickets, total] = await prisma.$transaction([
    prisma.customerTicket.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: "desc" },
      include: {
        messages: {
          orderBy: { createdAt: "asc" },
        },
      },
    }),
    prisma.customerTicket.count({ where }),
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    data: tickets,
    pagination: {
      total,
      page,
      limit,
      totalPages,
    },
  };
};

export const getTicketById = async (
  tenantId: string,
  customerAccountId: string,
  ticketId: string,
) => {
  const ticket = await prisma.customerTicket.findFirst({
    where: { id: ticketId, tenantId, customerAccountId },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
      },
      assignedTo: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
    },
  });

  if (!ticket) {
    return { error: "NOT_FOUND" as const, message: "Ticket not found" };
  }

  return { data: ticket };
};

export const createTicket = async (
  tenantId: string,
  customerAccountId: string,
  input: CreateCustomerTicketInput,
) => {
  const ticket = await prisma.customerTicket.create({
    data: {
      tenantId,
      customerAccountId,
      subject: input.subject,
      category: input.category,
      priority: input.priority || "medium",
      messages: {
        create: {
          tenantId,
          senderType: "customer",
          senderId: customerAccountId,
          content: input.message,
        },
      },
    },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
      },
    },
  });

  return { data: ticket };
};

export const replyToTicket = async (
  tenantId: string,
  customerAccountId: string,
  ticketId: string,
  input: ReplyCustomerTicketInput,
) => {
  const ticket = await prisma.customerTicket.findFirst({
    where: { id: ticketId, tenantId, customerAccountId },
  });

  if (!ticket) {
    return { error: "NOT_FOUND" as const, message: "Ticket not found" };
  }

  const message = await prisma.customerTicketMessage.create({
    data: {
      tenantId,
      ticketId,
      senderType: "customer",
      senderId: customerAccountId,
      content: input.message,
      attachments: input.attachments || [],
    },
  });

  await prisma.customerTicket.update({
    where: { id: ticketId },
    data: { updatedAt: new Date() },
  });

  return { data: message };
};

export const closeTicket = async (
  tenantId: string,
  customerAccountId: string,
  ticketId: string,
  input?: CloseCustomerTicketInput,
) => {
  const ticket = await prisma.customerTicket.findFirst({
    where: { id: ticketId, tenantId, customerAccountId },
  });

  if (!ticket) {
    return { error: "NOT_FOUND" as const, message: "Ticket not found" };
  }

  if (input?.reason) {
    await prisma.customerTicketMessage.create({
      data: {
        tenantId,
        ticketId,
        senderType: "customer",
        senderId: customerAccountId,
        content: `Ticket closed by customer: ${input.reason}`,
      },
    });
  }

  const updated = await prisma.customerTicket.update({
    where: { id: ticketId },
    data: {
      status: "closed",
      resolvedAt: new Date(),
      updatedAt: new Date(),
    },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
      },
    },
  });

  return { data: updated };
};

export const getCustomerWarrantyClaims = async (
  tenantId: string,
  customerAccountId: string,
  query: CustomerWarrantyClaimQueryInput = {},
) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(Math.max(1, Number(query.limit) || 20), 100);
  const skip = (page - 1) * limit;

  const where = {
    tenantId,
    customerAccountId,
    ...(query.status && { status: query.status }),
  };

  const [claims, total] = await prisma.$transaction([
    prisma.warrantyClaim.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        unit: {
          select: {
            id: true,
            unitNumber: true,
            floor: {
              select: {
                floorNumber: true,
                tower: {
                  select: {
                    name: true,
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
      },
    }),
    prisma.warrantyClaim.count({ where }),
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    data: claims,
    pagination: {
      total,
      page,
      limit,
      totalPages,
    },
  };
};

export const getWarrantyClaimById = async (
  tenantId: string,
  customerAccountId: string,
  claimId: string,
) => {
  const claim = await prisma.warrantyClaim.findFirst({
    where: { id: claimId, tenantId, customerAccountId },
    include: {
      unit: {
        select: {
          id: true,
          unitNumber: true,
          floor: {
            select: {
              floorNumber: true,
              tower: {
                select: {
                  name: true,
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
    },
  });

  if (!claim) {
    return { error: "NOT_FOUND" as const, message: "Warranty claim not found" };
  }

  return { data: claim };
};

export const createWarrantyClaim = async (
  tenantId: string,
  customerAccountId: string,
  input: CreateWarrantyClaimInput,
) => {
  // Verify unit belongs to one of the customer's bookings
  const customer = await prisma.customerAccount.findFirst({
    where: { id: customerAccountId, tenantId },
    include: { customerBookings: { include: { booking: true } } },
  });

  if (!customer) {
    return { error: "NOT_FOUND" as const, message: "Customer not found" };
  }

  const ownsUnit = customer.customerBookings.some(
    (cb) =>
      !cb.deletedAt &&
      !cb.booking.deletedAt &&
      cb.booking.unitId === input.unitId,
  );
  if (!ownsUnit) {
    return {
      error: "FORBIDDEN" as const,
      message: "Cannot claim warranty for an unowned unit",
    };
  }

  const claim = await prisma.warrantyClaim.create({
    data: {
      tenantId,
      customerAccountId,
      unitId: input.unitId,
      title: input.title,
      description: input.description,
      attachments: input.attachments || [],
    },
    include: {
      unit: true,
    },
  });

  return { data: claim };
};
