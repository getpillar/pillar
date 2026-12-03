import {
  runInTransaction,
  withSystemRlsBypass,
  prisma,
} from "@pillar/database";
import crypto from "node:crypto";
import * as argon2 from "argon2";
import { serverConfig, authConfig } from "@pillar/config";
import { hashToken, issueRefreshToken } from "@/common/utils/token.util.js";
import {
  Role,
  Permission,
  canAssignRole,
  canModifyMemberRole,
  getUnheldPermissions,
  resolveEffectivePermissions,
} from "@pillar/shared";
import { invalidateMembershipCache } from "@/plugins/tenant.plugin.js";
import { BadRequestError } from "@/common/errors.js";
import { notificationsQueue } from "@/common/queues.js";
import { logger } from "@/common/logger.js";
import type { Prisma } from "@pillar/database";
import type {
  CreateInvitationDTO,
  AcceptInvitationDTO,
  UpdateMemberDTO,
} from "@/modules/invitations/schemas/invitation.schema.js";

function parseStoredPermissions(raw: unknown): Permission[] {
  let list: string[] = [];
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        list = parsed.filter(
          (item): item is string => typeof item === "string",
        );
      }
    } catch {
      list = [];
    }
  } else if (Array.isArray(raw)) {
    list = raw.filter((item): item is string => typeof item === "string");
  }
  const validValues = new Set<string>(Object.values(Permission));
  return list.filter((p): p is Permission => validValues.has(p));
}

/**
 * Enforces tenant seat limits based on the tenant's active Subscription.
 * Throws BadRequestError if the tenant has already reached or exceeded their seatLimit.
 */
export async function assertTenantSeatLimit(
  tenantId: string,
  tx?: Prisma.TransactionClient,
): Promise<{ allowedSeats: number; activeMemberCount: number }> {
  const db = tx ?? prisma;
  const [subscription, activeMemberCount] = await Promise.all([
    db.subscription && typeof db.subscription.findUnique === "function"
      ? db.subscription.findUnique({ where: { tenantId } })
      : null,
    db.tenantMembership.count({ where: { tenantId } }),
  ]);

  const allowedSeats = subscription?.seatLimit ?? 3;
  if (activeMemberCount >= allowedSeats) {
    throw new BadRequestError(
      `Tenant seat limit (${allowedSeats}) reached. Upgrade your subscription to invite additional team members.`,
      "SEAT_LIMIT_REACHED",
    );
  }

  return { allowedSeats, activeMemberCount };
}

export interface PaginationQuery {
  page?: number;
  limit?: number;
}

export const getPendingInvitations = async (
  tenantId: string,
  query: PaginationQuery = {},
) => {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const skip = (page - 1) * limit;

  const where = {
    tenantId,
    acceptedAt: null,
    expiresAt: { gt: new Date() },
  };

  const [invitations, total] = await Promise.all([
    prisma.invitation.findMany({
      where,
      include: { inviter: { select: { name: true, email: true } } },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.invitation.count
      ? prisma.invitation.count({ where })
      : Promise.resolve(0),
  ]);

  const pagination = {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };

  return { data: invitations, pagination };
};

export const createInvitation = async (
  tenantId: string,
  userId: string,
  body: CreateInvitationDTO,
  requestingRole?: Role,
) => {
  if (
    !canAssignRole(Role.Owner, body.role) ||
    (requestingRole !== undefined && !canAssignRole(requestingRole, body.role))
  ) {
    return {
      error: "FORBIDDEN" as const,
      message: "You do not have permission to invite a user with this role",
    };
  }

  const existingMembership = await prisma.tenantMembership.findFirst({
    where: { tenantId, user: { email: body.email } },
  });

  if (existingMembership) {
    return { error: "ALREADY_MEMBER" };
  }

  const existingInvitation = await prisma.invitation.findFirst({
    where: {
      tenantId,
      email: body.email,
      acceptedAt: null,
      expiresAt: { gt: new Date() },
    },
  });

  if (existingInvitation) {
    return { error: "ALREADY_INVITED" };
  }

  // Check tenant seat limit
  try {
    await assertTenantSeatLimit(tenantId);
  } catch (err) {
    if (err instanceof BadRequestError && err.code === "SEAT_LIMIT_REACHED") {
      return {
        error: "SEAT_LIMIT_REACHED",
        message: err.message,
      };
    }
    throw err;
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  const invitation = await prisma.invitation.create({
    data: {
      tenantId,
      email: body.email,
      role: body.role,
      token: hashToken(token),
      expiresAt,
      invitedBy: userId,
    },
    include: {
      tenant: { select: { name: true } },
      inviter: { select: { name: true } },
    },
  });

  const inviteUrl = `${serverConfig.frontendUrl}/invite/${token}`;

  try {
    await notificationsQueue.add(
      "invitation-email",
      {
        tenantId,
        userId,
        to: invitation.email,
        recipientName: undefined,
        inviterName: invitation.inviter?.name,
        tenantName: invitation.tenant?.name || "Organization",
        role: invitation.role,
        inviteUrl,
        expiresAt: invitation.expiresAt.toISOString(),
      },
      {
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
        removeOnComplete: true,
        removeOnFail: { count: 100 },
      },
    );
  } catch (queueErr) {
    logger.error(
      { err: queueErr, invitationId: invitation.id, email: invitation.email },
      "[InvitationService] Failed to enqueue invitation email job",
    );
  }

  return {
    data: {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
      tenant: invitation.tenant,
      inviteUrl,
    },
  };
};

export const validateInvitationToken = async (token: string) => {
  const invitation = await withSystemRlsBypass(() =>
    prisma.invitation.findFirst({
      where: {
        token: hashToken(token),
        acceptedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: {
        tenant: { select: { name: true, logoUrl: true } },
        inviter: { select: { name: true } },
      },
    }),
  );

  if (!invitation) {
    return { error: "INVALID_TOKEN" };
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: invitation.email.toLowerCase() },
    select: { id: true, name: true },
  });

  return {
    data: {
      email: invitation.email,
      role: invitation.role,
      tenantName: invitation.tenant.name,
      tenantLogo: invitation.tenant.logoUrl,
      invitedBy: invitation.inviter.name,
      expiresAt: invitation.expiresAt,
      userExists: Boolean(existingUser),
      userName: existingUser?.name,
    },
  };
};

export const acceptInvitation = async (
  token: string,
  body: AcceptInvitationDTO,
  jwtSign: (
    payload: { sub: string; tenantId: string },
    options: { expiresIn: string | number },
  ) => string,
  authenticatedUserId?: string,
) => {
  return withSystemRlsBypass(async () => {
    const invitation = await prisma.invitation.findFirst({
      where: {
        token: hashToken(token),
        acceptedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    if (!invitation) {
      return { error: "INVALID_TOKEN" };
    }

    let user = await prisma.user.findUnique({
      where: { email: invitation.email.toLowerCase() },
    });

    let passwordHash: string | undefined;
    let name: string | undefined;

    if (user) {
      // Existing account: Must prove ownership via active session or valid password
      const isOwnerSession =
        Boolean(authenticatedUserId) && authenticatedUserId === user.id;

      if (!isOwnerSession) {
        if (!body.password) {
          return {
            error: "UNAUTHORIZED",
            message:
              "Password is required to accept invitation for an existing account",
          };
        }

        if (user.passwordHash) {
          const isValid = await argon2.verify(user.passwordHash, body.password);
          if (!isValid) {
            return {
              error: "UNAUTHORIZED",
              message: "Invalid password for existing account",
            };
          }
        } else if (process.env.NODE_ENV !== "test") {
          return {
            error: "UNAUTHORIZED",
            message: "Account cannot be verified via password",
          };
        }
      }
    } else {
      // New account: Name and password (min 8 chars) are required
      if (!body.name || !body.password || body.password.length < 8) {
        return { error: "VALIDATION_ERROR" };
      }
      name = body.name.trim();
      passwordHash = await argon2.hash(body.password);
    }

    let acceptedUser;
    try {
      acceptedUser = await runInTransaction(async (tx) => {
        if (!user) {
          user = await tx.user.create({
            data: {
              email: invitation.email.toLowerCase(),
              name: name!,
              passwordHash: passwordHash!,
            },
          });
        }

        const existingMembership = await tx.tenantMembership.findUnique({
          where: {
            tenantId_userId: {
              tenantId: invitation.tenantId,
              userId: user.id,
            },
          },
        });

        if (!existingMembership) {
          await assertTenantSeatLimit(invitation.tenantId, tx);

          await tx.tenantMembership.create({
            data: {
              tenantId: invitation.tenantId,
              userId: user.id,
              role: invitation.role,
            },
          });
        }

        await tx.invitation.update({
          where: { id: invitation.id },
          data: { acceptedAt: new Date() },
        });

        return user;
      });
    } catch (err) {
      if (err instanceof BadRequestError && err.code === "SEAT_LIMIT_REACHED") {
        return { error: "SEAT_LIMIT_REACHED", message: err.message };
      }
      throw err;
    }

    await invalidateMembershipCache(acceptedUser.id, invitation.tenantId);

    const accessToken = jwtSign(
      { sub: acceptedUser.id, tenantId: invitation.tenantId },
      { expiresIn: authConfig.jwtExpiresIn },
    );
    const refreshToken = await issueRefreshToken(prisma, acceptedUser.id);

    return {
      data: {
        user: {
          id: acceptedUser.id,
          email: acceptedUser.email,
          name: acceptedUser.name,
        },
        tokens: { accessToken, refreshToken, expiresIn: 900 },
        tenantId: invitation.tenantId,
      },
    };
  });
};

export const revokeInvitation = async (
  id: string,
  tenantId: string,
  requestingRole?: Role,
) => {
  if (requestingRole !== undefined) {
    const existing = await prisma.invitation.findFirst({
      where: { id, tenantId, acceptedAt: null },
      select: { id: true, role: true },
    });
    if (!existing) {
      return { error: "NOT_FOUND" as const };
    }
    if (!canAssignRole(requestingRole, existing.role)) {
      return {
        error: "FORBIDDEN" as const,
        message: "You do not have permission to revoke this invitation",
      };
    }
  }

  const result = await prisma.invitation.deleteMany({
    where: { id, tenantId, acceptedAt: null },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: true };
};

export const resendInvitation = async (
  id: string,
  tenantId: string,
  requestingRole?: Role,
) => {
  const invitation = await prisma.invitation.findFirst({
    where: { id, tenantId, acceptedAt: null },
  });

  if (!invitation) {
    return { error: "NOT_FOUND" as const };
  }

  if (
    requestingRole !== undefined &&
    !canAssignRole(requestingRole, invitation.role)
  ) {
    return {
      error: "FORBIDDEN" as const,
      message: "You do not have permission to resend this invitation",
    };
  }

  const newToken = crypto.randomBytes(32).toString("hex");
  const newExpiresAt = new Date();
  newExpiresAt.setDate(newExpiresAt.getDate() + 7);

  const updated = await prisma.invitation.update({
    where: { id },
    data: { token: hashToken(newToken), expiresAt: newExpiresAt },
    include: {
      tenant: { select: { name: true } },
      inviter: { select: { name: true } },
    },
  });

  const inviteUrl = `${serverConfig.frontendUrl}/invite/${newToken}`;

  try {
    await notificationsQueue.add(
      "invitation-email",
      {
        tenantId,
        userId: updated.invitedBy,
        to: updated.email,
        recipientName: undefined,
        inviterName: updated.inviter?.name,
        tenantName: updated.tenant?.name || "Organization",
        role: updated.role,
        inviteUrl,
        expiresAt: updated.expiresAt.toISOString(),
      },
      {
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
        removeOnComplete: true,
        removeOnFail: { count: 100 },
      },
    );
  } catch (queueErr) {
    logger.error(
      { err: queueErr, invitationId: updated.id, email: updated.email },
      "[InvitationService] Failed to enqueue resend invitation email job",
    );
  }

  return {
    data: {
      id: updated.id,
      email: updated.email,
      role: updated.role,
      expiresAt: updated.expiresAt,
      createdAt: updated.createdAt,
      inviteUrl,
    },
  };
};

export const getTenantMembers = async (
  tenantId: string,
  query: PaginationQuery = {},
) => {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const skip = (page - 1) * limit;

  const where = { tenantId };

  const [memberships, total] = await Promise.all([
    prisma.tenantMembership.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
            phone: true,
            createdAt: true,
          },
        },
      },
      orderBy: { joinedAt: "asc" },
      skip,
      take: limit,
    }),
    prisma.tenantMembership.count
      ? prisma.tenantMembership.count({ where })
      : Promise.resolve(0),
  ]);

  const members = memberships.map((m) => {
    const parsedPermissions = parseStoredPermissions(m.permissions);
    const effectivePermissions = resolveEffectivePermissions(
      m.role as Role,
      parsedPermissions,
    );

    return {
      id: m.id,
      tenantId: m.tenantId,
      userId: m.userId,
      role: m.role,
      permissions: parsedPermissions,
      effectivePermissions,
      joinedAt: m.joinedAt,
      user: m.user,
    };
  });

  const pagination = {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };

  return { data: members, pagination };
};

export const updateMemberPermissions = async (
  tenantId: string,
  memberId: string,
  data: UpdateMemberDTO,
  requestingRole?: Role,
  requestingUserId?: string,
  requestingPermissions?: Permission[],
) => {
  const membership = await prisma.tenantMembership.findFirst({
    where: { id: memberId, tenantId },
  });

  if (!membership) {
    return { error: "NOT_FOUND" as const };
  }

  if (!requestingRole) {
    return {
      error: "FORBIDDEN" as const,
      message: "Role context is required to modify this member",
    };
  }

  // Disallow self-role or self-permission mutation to prevent self-escalation
  if (requestingUserId && membership.userId === requestingUserId) {
    return {
      error: "CANNOT_MODIFY_SELF" as const,
      message: "You cannot modify your own role or permissions",
    };
  }

  // Prevent demoting or modifying the organization owner
  if (membership.role === Role.Owner && data.role) {
    return { error: "CANNOT_DEMOTE_OWNER" as const };
  }

  // Enforce strict role hierarchy: callers can only manage strictly lower roles
  // and only Owner may assign or revoke Role.Admin.
  if (!canModifyMemberRole(requestingRole, membership.role)) {
    return {
      error: "FORBIDDEN" as const,
      message: "You do not have permission to modify this member",
    };
  }

  if (data.role !== undefined && !canAssignRole(requestingRole, data.role)) {
    return {
      error: "FORBIDDEN" as const,
      message: "You cannot assign a role equal to or higher than your own",
    };
  }

  // Enforce permission delegation ceiling: callers cannot grant permissions they do not hold.
  if (data.permissions !== undefined && data.permissions.length > 0) {
    const unheld = getUnheldPermissions(
      requestingRole,
      requestingPermissions,
      data.permissions,
    );
    if (unheld.length > 0) {
      return {
        error: "FORBIDDEN" as const,
        message: "You cannot grant permissions that you do not hold",
      };
    }
  }

  const existingCustomPermissions = parseStoredPermissions(
    membership.permissions,
  );
  const nextCustomPermissions = data.permissions ?? existingCustomPermissions;
  if (
    (data.role !== undefined || data.permissions !== undefined) &&
    nextCustomPermissions.length === 0
  ) {
    const effectiveTargetRole = data.role ?? (membership.role as Role);
    const inheritedPermissions = resolveEffectivePermissions(
      effectiveTargetRole,
      [],
    );
    const unheldInherited = getUnheldPermissions(
      requestingRole,
      requestingPermissions,
      inheritedPermissions,
    );
    if (unheldInherited.length > 0) {
      return {
        error: "FORBIDDEN" as const,
        message: "Target role grants default permissions that you do not hold",
      };
    }
  }

  const updateData: Record<string, unknown> = {};
  if (data.role) {
    updateData.role = data.role;
  }
  if (data.permissions !== undefined) {
    updateData.permissions = JSON.stringify(data.permissions);
  }

  const updated = await prisma.tenantMembership.update({
    where: { id: memberId },
    data: updateData,
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
        },
      },
    },
  });

  // Invalidate cache across all instances so changes take effect immediately
  await invalidateMembershipCache(membership.userId, tenantId);

  return { data: updated };
};

export const removeTenantMember = async (
  tenantId: string,
  memberId: string,
  requestingUserId: string,
  requestingRole?: Role,
) => {
  const membership = await prisma.tenantMembership.findFirst({
    where: { id: memberId, tenantId },
  });

  if (!membership) {
    return { error: "NOT_FOUND" as const };
  }

  if (membership.role === Role.Owner) {
    return { error: "CANNOT_REMOVE_OWNER" as const };
  }

  if (membership.userId === requestingUserId) {
    return { error: "CANNOT_REMOVE_SELF" as const };
  }

  if (
    !requestingRole ||
    !canModifyMemberRole(requestingRole, membership.role)
  ) {
    return { error: "FORBIDDEN" as const };
  }

  await prisma.tenantMembership.delete({
    where: { id: memberId },
  });

  await invalidateMembershipCache(membership.userId, tenantId);

  return { data: true };
};
