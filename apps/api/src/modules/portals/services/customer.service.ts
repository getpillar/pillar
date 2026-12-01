import { prisma, type ConstructionMilestone } from "@pillar/database";
import * as argon2 from "argon2";
import type {
  CustomerLoginInput,
  CustomerRegisterInput,
  CustomerProfile,
} from "@pillar/shared";

export const login = async (
  tenantId: string,
  input: CustomerLoginInput,
  signJwt: (
    payload: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => string,
) => {
  const customer = await prisma.customerAccount.findFirst({
    where: {
      tenantId,
      email: input.email.toLowerCase(),
      deletedAt: null,
    },
  });

  if (!customer || !customer.isActive) {
    return {
      error: "UNAUTHORIZED",
      message: "Invalid credentials or inactive account",
    };
  }

  const isValid = await argon2.verify(customer.passwordHash, input.password);
  if (!isValid) {
    return { error: "UNAUTHORIZED", message: "Invalid credentials" };
  }

  await prisma.customerAccount.update({
    where: { id: customer.id },
    data: { lastLoginAt: new Date() },
  });

  const token = signJwt(
    {
      sub: customer.id,
      tenantId: customer.tenantId,
      type: "customer",
    },
    { expiresIn: "7d" },
  );

  return { data: { token, customer } };
};

export const register = async (
  tenantId: string,
  input: CustomerRegisterInput,
) => {
  const existing = await prisma.customerAccount.findFirst({
    where: {
      tenantId,
      email: input.email.toLowerCase(),
      deletedAt: null,
    },
  });

  if (existing) {
    return { error: "CONFLICT", message: "Customer account already exists" };
  }

  const passwordHash = await argon2.hash(input.password);

  const customer = await prisma.customerAccount.create({
    data: {
      tenantId,
      email: input.email.toLowerCase(),
      passwordHash,
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
    },
  });

  return { data: customer };
};

export const getCurrentCustomer = async (
  tenantId: string,
  customerId: string,
) => {
  const customer = await prisma.customerAccount.findFirst({
    where: {
      id: customerId,
      tenantId,
      isActive: true,
    },
    include: {
      tenant: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
    },
  });

  if (!customer) {
    return { error: "NOT_FOUND" as const, message: "Customer not found" };
  }

  const profile: CustomerProfile = {
    id: customer.id,
    email: customer.email,
    firstName: customer.firstName,
    lastName: customer.lastName,
    phone: customer.phone,
    profilePicture: customer.profilePicture,
    tenantId: customer.tenantId,
    tenantName: customer.tenant?.name,
    tenantSlug: customer.tenant?.slug,
    isActive: customer.isActive,
    lastLoginAt: customer.lastLoginAt,
    createdAt: customer.createdAt,
    updatedAt: customer.updatedAt,
  };

  return { data: profile };
};

export const getDashboardData = async (
  tenantId: string,
  customerId: string,
) => {
  const customer = await prisma.customerAccount.findFirst({
    where: { id: customerId, tenantId, deletedAt: null },
    include: {
      customerBookings: {
        include: {
          booking: {
            include: {
              unit: {
                include: {
                  floor: {
                    include: {
                      tower: true,
                    },
                  },
                },
              },
              lead: true,
            },
          },
        },
      },
    },
  });

  if (!customer) {
    return { error: "NOT_FOUND", message: "Customer not found" };
  }

  const activeBookings = customer.customerBookings.filter(
    (cb) =>
      !cb.deletedAt && !cb.booking.deletedAt && cb.booking.status === "booked",
  );

  // Fetch upcoming milestones for units/projects booked by customer
  const projectIds = activeBookings
    .map((cb) => cb.booking.unit.floor.tower.projectId)
    .filter(Boolean) as string[];
  const uniqueProjectIds = [...new Set(projectIds)];

  let milestones: ConstructionMilestone[] = [];
  if (uniqueProjectIds.length > 0) {
    milestones = await prisma.constructionMilestone.findMany({
      where: {
        tenantId,
        projectId: { in: uniqueProjectIds },
      },
      orderBy: { targetDate: "asc" },
      take: 5,
    });
  }

  return {
    data: {
      customer: {
        firstName: customer.firstName,
        lastName: customer.lastName,
        email: customer.email,
      },
      bookings: activeBookings.map((cb) => ({
        id: cb.bookingId,
        unitNo: cb.booking.unit.unitNumber,
        agreementValue: cb.booking.agreementValue,
        bookingDate: cb.booking.bookingDate,
      })),
      upcomingMilestones: milestones,
    },
  };
};
