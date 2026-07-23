import { runInTransaction, prisma } from "@pillar/database";
import crypto from "node:crypto";
import { serverConfig, authConfig } from "@pillar/config";
import { hashToken, issueRefreshToken } from "@/common/utils/token.util.js";
import type {
  CreateInvitationDTO,
  AcceptInvitationDTO,
} from "@/modules/invitations/schemas/invitation.schema.js";

export const getPendingInvitations = async (tenantId: string) => {
  const invitations = await prisma.invitation.findMany({
    where: { tenantId, acceptedAt: null, expiresAt: { gt: new Date() } },
    include: { inviter: { select: { name: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return { data: invitations };
};

export const createInvitation = async (
  tenantId: string,
  userId: string,
  body: CreateInvitationDTO,
) => {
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
    include: { tenant: { select: { name: true } } },
  });

  const inviteUrl = `${serverConfig.frontendUrl}/invite/${token}`;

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
  const invitation = await prisma.invitation.findFirst({
    where: {
      token: hashToken(token),
      acceptedAt: null,
      expiresAt: { gt: new Date() },
    },
    include: {
      tenant: { select: { name: true, logoUrl: true } },
      inviter: { select: { name: true } },
    },
  });

  if (!invitation) {
    return { error: "INVALID_TOKEN" };
  }

  return {
    data: {
      email: invitation.email,
      role: invitation.role,
      tenantName: invitation.tenant.name,
      tenantLogo: invitation.tenant.logoUrl,
      invitedBy: invitation.inviter.name,
      expiresAt: invitation.expiresAt,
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
) => {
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
    where: { email: invitation.email },
  });

  let passwordHash: string | undefined;
  let name: string | undefined;

  if (!user) {
    if (!body.name || !body.password || body.password.length < 8) {
      return { error: "VALIDATION_ERROR" };
    }
    name = body.name;
    const argon2 = await import("argon2");
    passwordHash = await argon2.hash(body.password);
  }

  const acceptedUser = await runInTransaction(async (tx) => {
    if (!user) {
      user = await tx.user.create({
        data: {
          email: invitation.email,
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
};

export const revokeInvitation = async (id: string, tenantId: string) => {
  const result = await prisma.invitation.deleteMany({
    where: { id, tenantId, acceptedAt: null },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const resendInvitation = async (id: string, tenantId: string) => {
  const invitation = await prisma.invitation.findFirst({
    where: { id, tenantId, acceptedAt: null },
  });

  if (!invitation) {
    return { error: "NOT_FOUND" };
  }

  const newToken = crypto.randomBytes(32).toString("hex");
  const newExpiresAt = new Date();
  newExpiresAt.setDate(newExpiresAt.getDate() + 7);

  const updated = await prisma.invitation.update({
    where: { id },
    data: { token: hashToken(newToken), expiresAt: newExpiresAt },
  });

  const inviteUrl = `${serverConfig.frontendUrl}/invite/${newToken}`;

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
