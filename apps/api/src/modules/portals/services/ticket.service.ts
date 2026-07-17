import { prisma } from "@pillar/database";
import type {
  CreateCustomerTicketInput,
  ReplyCustomerTicketInput,
  CreateWarrantyClaimInput,
} from "@pillar/shared";

export const getCustomerTickets = async (
  tenantId: string,
  customerAccountId: string,
) => {
  const tickets = await prisma.customerTicket.findMany({
    where: { tenantId, customerAccountId },
    orderBy: { updatedAt: "desc" },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
      },
    },
  });
  return { data: tickets };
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
          senderType: "customer",
          senderId: customerAccountId,
          content: input.message,
        },
      },
    },
    include: {
      messages: true,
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
  const ticket = await prisma.customerTicket.findUnique({
    where: { id: ticketId, tenantId, customerAccountId },
  });

  if (!ticket) {
    return { error: "NOT_FOUND", message: "Ticket not found" };
  }

  const message = await prisma.customerTicketMessage.create({
    data: {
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

export const getCustomerWarrantyClaims = async (
  tenantId: string,
  customerAccountId: string,
) => {
  const claims = await prisma.warrantyClaim.findMany({
    where: { tenantId, customerAccountId },
    orderBy: { createdAt: "desc" },
    include: {
      unit: true,
    },
  });
  return { data: claims };
};

export const createWarrantyClaim = async (
  tenantId: string,
  customerAccountId: string,
  input: CreateWarrantyClaimInput,
) => {
  // Verify unit belongs to one of the customer's bookings
  const customer = await prisma.customerAccount.findUnique({
    where: { id: customerAccountId, tenantId },
    include: { customerBookings: { include: { booking: true } } },
  });

  if (!customer) {
    return { error: "NOT_FOUND", message: "Customer not found" };
  }

  const ownsUnit = customer.customerBookings.some(
    (cb) => cb.booking.unitId === input.unitId,
  );
  if (!ownsUnit) {
    return {
      error: "FORBIDDEN",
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
  });

  return { data: claim };
};
