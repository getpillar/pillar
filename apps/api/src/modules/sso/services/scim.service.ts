import crypto from "node:crypto";
import {
  appendTamperEvidentAuditLog,
  prisma,
  runInTransaction,
  tenantContext,
  withSystemRlsBypass,
} from "@pillar/database";
import {
  Role,
  SSO_ASSIGNABLE_ROLES,
  type CreateScimTokenInput,
  type CreateScimTokenResponse,
  type ScimGroupResource,
  type ScimListResponse,
  type ScimTokenDTO,
  type ScimUserResource,
  type SsoAssignableRole,
} from "@pillar/shared";
import { invalidateMembershipCache } from "@/plugins/tenant.plugin.js";
import { invalidateUserProfileCache } from "@/common/services/auth-cache.service.js";
import { assertTenantSeatLimit } from "@/modules/invitations/services/invitation.service.js";
import { hashToken } from "@/common/utils/token.util.js";
import { SsoError } from "./sso.service.js";

const SCIM_USER_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:User";
const SCIM_GROUP_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:Group";
const SCIM_LIST_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:ListResponse";

function toScimTokenDto(row: {
  id: string;
  tenantId: string;
  name: string;
  tokenPrefix: string;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}): ScimTokenDTO {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    tokenPrefix: row.tokenPrefix,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function sanitizeScimRole(rawRole?: string): SsoAssignableRole {
  if (
    rawRole &&
    (SSO_ASSIGNABLE_ROLES as readonly string[]).includes(rawRole.toLowerCase())
  ) {
    return rawRole.toLowerCase() as SsoAssignableRole;
  }
  return Role.Member;
}

function splitName(fullName: string): {
  givenName: string;
  familyName: string;
} {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) {
    return { givenName: parts[0] ?? "", familyName: "" };
  }
  return {
    givenName: parts[0] ?? "",
    familyName: parts.slice(1).join(" "),
  };
}

function toScimUserResource(params: {
  user: {
    id: string;
    email: string;
    name: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  };
  role: string;
  externalId?: string | null;
}): ScimUserResource {
  const { givenName, familyName } = splitName(params.user.name);
  return {
    schemas: [SCIM_USER_SCHEMA],
    id: params.user.id,
    ...(params.externalId ? { externalId: params.externalId } : {}),
    userName: params.user.email,
    displayName: params.user.name,
    name: {
      formatted: params.user.name,
      givenName,
      familyName,
    },
    emails: [
      {
        value: params.user.email,
        type: "work",
        primary: true,
      },
    ],
    active: params.user.isActive !== false,
    roles: [
      {
        value: params.role,
        display: params.role,
        primary: true,
      },
    ],
    meta: {
      resourceType: "User",
      created: params.user.createdAt.toISOString(),
      lastModified: params.user.updatedAt.toISOString(),
      location: `/api/v1/scim/v2/Users/${params.user.id}`,
    },
  };
}

// ============================================================================
// Admin Token Management
// ============================================================================

export async function listScimTokens(
  tenantId: string,
): Promise<ScimTokenDTO[]> {
  const tokens = await prisma.scimToken.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
  });
  return tokens.map(toScimTokenDto);
}

export async function createScimToken(params: {
  tenantId: string;
  userId: string;
  input: CreateScimTokenInput;
}): Promise<CreateScimTokenResponse> {
  const plaintextToken = `scim_live_${crypto.randomBytes(32).toString("hex")}`;
  const tokenHash = hashToken(plaintextToken);
  const tokenPrefix = plaintextToken.slice(0, 18);
  const expiresAt = params.input.expiresInDays
    ? new Date(Date.now() + params.input.expiresInDays * 86_400_000)
    : null;

  const created = await prisma.scimToken.create({
    data: {
      tenantId: params.tenantId,
      name: params.input.name,
      tokenHash,
      tokenPrefix,
      createdById: params.userId,
      expiresAt,
    },
  });

  await tenantContext.run(
    { tenantId: params.tenantId, userId: params.userId },
    () =>
      runInTransaction((tx) =>
        appendTamperEvidentAuditLog(tx, {
          tenantId: params.tenantId,
          userId: params.userId,
          action: "SCIM_TOKEN_CREATED",
          model: "ScimToken",
          recordId: created.id,
          newData: { name: created.name, tokenPrefix },
        }),
      ),
  );

  return {
    token: toScimTokenDto(created),
    plaintextToken,
  };
}

export async function revokeScimToken(params: {
  tenantId: string;
  userId: string;
  tokenId: string;
}): Promise<void> {
  const existing = await prisma.scimToken.findFirst({
    where: { id: params.tokenId, tenantId: params.tenantId },
  });
  if (!existing) {
    throw new SsoError("NOT_FOUND", "SCIM token not found", 404);
  }
  await prisma.scimToken.update({
    where: { id: existing.id },
    data: { revokedAt: existing.revokedAt ?? new Date() },
  });
  await tenantContext.run(
    { tenantId: params.tenantId, userId: params.userId },
    () =>
      runInTransaction((tx) =>
        appendTamperEvidentAuditLog(tx, {
          tenantId: params.tenantId,
          userId: params.userId,
          action: "SCIM_TOKEN_REVOKED",
          model: "ScimToken",
          recordId: existing.id,
          newData: { name: existing.name },
        }),
      ),
  );
}

// ============================================================================
// SCIM Bearer Auth Verification (Pinned Tenant Context + Entitlement Check)
// ============================================================================

export async function authenticateScimBearerToken(
  rawBearerToken: string,
): Promise<{
  tenantId: string;
  tokenId: string;
}> {
  const tokenHash = hashToken(rawBearerToken.trim());
  return withSystemRlsBypass(async () => {
    const tokenRecord = await prisma.scimToken.findUnique({
      where: { tokenHash },
      include: {
        tenant: {
          include: {
            subscription: true,
          },
        },
      },
    });

    if (!tokenRecord || tokenRecord.revokedAt) {
      throw new SsoError(
        "SCIM_UNAUTHORIZED",
        "Invalid or revoked SCIM bearer token",
        401,
      );
    }

    if (
      tokenRecord.expiresAt &&
      tokenRecord.expiresAt.getTime() <= Date.now()
    ) {
      throw new SsoError(
        "SCIM_UNAUTHORIZED",
        "SCIM bearer token has expired",
        401,
      );
    }

    // Verify tenant holds active "sso" entitlement
    const planTier = tokenRecord.tenant?.subscription?.planTier;
    const ssoEntitlement = planTier
      ? await prisma.planEntitlement.findUnique({
          where: {
            planTier_featureKey: {
              planTier,
              featureKey: "sso",
            },
          },
        })
      : null;

    if (!ssoEntitlement?.isEnabled && planTier !== "ENTERPRISE") {
      throw new SsoError(
        "UPGRADE_REQUIRED",
        "SCIM 2.0 provisioning requires the Enterprise plan",
        403,
      );
    }

    await prisma.scimToken.update({
      where: { id: tokenRecord.id },
      data: { lastUsedAt: new Date() },
    });

    return {
      tenantId: tokenRecord.tenantId,
      tokenId: tokenRecord.id,
    };
  });
}

// ============================================================================
// SCIM 2.0 Users & Groups Operations
// ============================================================================

function parseEqFilter(
  filter?: string,
): { field: string; value: string } | null {
  if (!filter) return null;
  const trimmed = filter.trim();
  const eqIndex = trimmed.toLowerCase().indexOf(" eq ");
  if (eqIndex <= 0) return null;
  const field = trimmed.slice(0, eqIndex).trim().toLowerCase();
  const rhs = trimmed.slice(eqIndex + 4).trim();
  if (!/^[a-z0-9_.]+$/.test(field)) return null;
  if (!rhs.startsWith('"') || !rhs.endsWith('"') || rhs.length < 3) return null;
  return {
    field,
    value: rhs.slice(1, -1).trim().toLowerCase(),
  };
}

export async function listScimUsers(params: {
  tenantId: string;
  filter?: string;
  startIndex: number;
  count: number;
}): Promise<ScimListResponse<ScimUserResource>> {
  return withSystemRlsBypass(async () => {
    const parsedFilter = parseEqFilter(params.filter);
    const memberships = await prisma.tenantMembership.findMany({
      where: {
        tenantId: params.tenantId,
        ...(parsedFilter && parsedFilter.field === "username"
          ? { user: { email: parsedFilter.value } }
          : parsedFilter && parsedFilter.field === "id"
            ? { userId: parsedFilter.value }
            : {}),
      },
      include: {
        user: {
          include: {
            externalIdentities: {
              where: { tenantId: params.tenantId, providerType: "scim" },
              take: 1,
            },
          },
        },
      },
      orderBy: { joinedAt: "asc" },
    });

    const filtered =
      parsedFilter && parsedFilter.field === "externalid"
        ? memberships.filter(
            (m) =>
              m.user.externalIdentities[0]?.subject.toLowerCase() ===
              parsedFilter.value,
          )
        : memberships;

    const totalResults = filtered.length;
    const offset = Math.max(0, params.startIndex - 1);
    const slice = filtered.slice(offset, offset + params.count);

    return {
      schemas: [SCIM_LIST_SCHEMA],
      totalResults,
      startIndex: params.startIndex,
      itemsPerPage: slice.length,
      Resources: slice.map((m) =>
        toScimUserResource({
          user: m.user,
          role: m.role,
          externalId: m.user.externalIdentities[0]?.subject ?? null,
        }),
      ),
    };
  });
}

export async function getScimUser(params: {
  tenantId: string;
  userId: string;
}): Promise<ScimUserResource> {
  return withSystemRlsBypass(async () => {
    const membership = await prisma.tenantMembership.findUnique({
      where: {
        tenantId_userId: {
          tenantId: params.tenantId,
          userId: params.userId,
        },
      },
      include: {
        user: {
          include: {
            externalIdentities: {
              where: { tenantId: params.tenantId, providerType: "scim" },
              take: 1,
            },
          },
        },
      },
    });

    if (!membership) {
      throw new SsoError("NOT_FOUND", `User ${params.userId} not found`, 404);
    }

    return toScimUserResource({
      user: membership.user,
      role: membership.role,
      externalId: membership.user.externalIdentities[0]?.subject ?? null,
    });
  });
}

export async function createOrSyncScimUser(params: {
  tenantId: string;
  input: {
    externalId?: string;
    userName: string;
    active?: boolean;
    displayName?: string;
    name?: { formatted?: string; givenName?: string; familyName?: string };
    emails?: Array<{ value: string; primary?: boolean }>;
    roles?: Array<{ value: string }>;
  };
}): Promise<ScimUserResource> {
  const primaryEmail = (
    params.input.emails?.find((e) => e.primary)?.value ??
    params.input.emails?.[0]?.value ??
    params.input.userName
  )
    .trim()
    .toLowerCase();

  const resolvedName =
    params.input.displayName?.trim() ||
    params.input.name?.formatted?.trim() ||
    [params.input.name?.givenName, params.input.name?.familyName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    primaryEmail.split("@")[0] ||
    "SCIM User";

  const requestedRole = sanitizeScimRole(params.input.roles?.[0]?.value);
  const isActive = params.input.active !== false;

  const result = await withSystemRlsBypass(async () =>
    tenantContext.run({ tenantId: params.tenantId }, () =>
      runInTransaction(async (tx) => {
        let user = await tx.user.findUnique({ where: { email: primaryEmail } });

        if (!user) {
          if (isActive) {
            await assertTenantSeatLimit(params.tenantId, tx);
          }
          user = await tx.user.create({
            data: {
              email: primaryEmail,
              name: resolvedName,
              passwordHash: null,
              isActive,
            },
          });
        } else {
          user = await tx.user.update({
            where: { id: user.id },
            data: {
              name: resolvedName,
              isActive,
            },
          });
        }

        const existingMembership = await tx.tenantMembership.findUnique({
          where: {
            tenantId_userId: {
              tenantId: params.tenantId,
              userId: user.id,
            },
          },
        });

        let finalRole: string = requestedRole;
        if (!existingMembership) {
          if (isActive) {
            await assertTenantSeatLimit(params.tenantId, tx);
          }
          await tx.tenantMembership.create({
            data: {
              tenantId: params.tenantId,
              userId: user.id,
              role: requestedRole,
            },
          });
        } else if (existingMembership.role !== Role.Owner) {
          await tx.tenantMembership.update({
            where: { id: existingMembership.id },
            data: { role: requestedRole },
          });
        } else {
          finalRole = Role.Owner;
        }

        const scimSubject = params.input.externalId ?? user.id;
        await tx.externalUserIdentity.upsert({
          where: {
            tenantId_providerType_subject: {
              tenantId: params.tenantId,
              providerType: "scim",
              subject: scimSubject,
            },
          },
          create: {
            tenantId: params.tenantId,
            userId: user.id,
            providerType: "scim",
            subject: scimSubject,
            email: primaryEmail,
            lastSyncedAt: new Date(),
          },
          update: {
            userId: user.id,
            email: primaryEmail,
            lastSyncedAt: new Date(),
          },
        });

        await appendTamperEvidentAuditLog(tx, {
          tenantId: params.tenantId,
          userId: user.id,
          action: "SCIM_USER_PROVISIONED",
          model: "User",
          recordId: user.id,
          newData: { email: primaryEmail, active: isActive, role: finalRole },
        });

        return { user, role: finalRole, externalId: scimSubject };
      }),
    ),
  );

  await Promise.all([
    invalidateMembershipCache(result.user.id, params.tenantId),
    invalidateUserProfileCache(result.user.id),
  ]);

  return toScimUserResource(result);
}

export async function patchScimUser(params: {
  tenantId: string;
  userId: string;
  operations: Array<{ op: string; path?: string; value?: unknown }>;
}): Promise<ScimUserResource> {
  return withSystemRlsBypass(async () => {
    const membership = await prisma.tenantMembership.findUnique({
      where: {
        tenantId_userId: {
          tenantId: params.tenantId,
          userId: params.userId,
        },
      },
      include: { user: true },
    });

    if (!membership) {
      throw new SsoError("NOT_FOUND", `User ${params.userId} not found`, 404);
    }

    let nextActive = membership.user.isActive;
    let nextName = membership.user.name;
    let nextRole = membership.role;

    for (const op of params.operations) {
      const normalizedOp = op.op.toLowerCase();
      const path = (op.path ?? "").toLowerCase();

      if (normalizedOp === "remove") {
        if (path === "active") {
          nextActive = false;
        }
        continue;
      }

      if (path === "active" && typeof op.value === "boolean") {
        nextActive = op.value;
      } else if (path === "displayname" && typeof op.value === "string") {
        nextName = op.value.trim();
      } else if (!path && op.value && typeof op.value === "object") {
        const valObj = op.value as Record<string, unknown>;
        if (typeof valObj.active === "boolean") {
          nextActive = valObj.active;
        }
        if (typeof valObj.displayName === "string") {
          nextName = valObj.displayName.trim();
        }
      } else if (path === "roles" && Array.isArray(op.value)) {
        const firstRole = op.value[0] as { value?: string } | undefined;
        if (firstRole?.value && membership.role !== Role.Owner) {
          nextRole = sanitizeScimRole(firstRole.value);
        }
      }
    }

    const updated = await tenantContext.run({ tenantId: params.tenantId }, () =>
      runInTransaction(async (tx) => {
        const updatedUser = await tx.user.update({
          where: { id: membership.userId },
          data: {
            isActive: nextActive,
            name: nextName,
          },
        });

        if (!nextActive) {
          await tx.refreshToken.updateMany({
            where: { userId: membership.userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }

        if (membership.role !== Role.Owner && nextRole !== membership.role) {
          await tx.tenantMembership.update({
            where: { id: membership.id },
            data: { role: nextRole },
          });
        }

        await appendTamperEvidentAuditLog(tx, {
          tenantId: params.tenantId,
          userId: membership.userId,
          action: nextActive ? "SCIM_USER_UPDATED" : "SCIM_USER_DEACTIVATED",
          model: "User",
          recordId: membership.userId,
          newData: { active: nextActive, name: nextName, role: nextRole },
        });

        return updatedUser;
      }),
    );

    await Promise.all([
      invalidateMembershipCache(membership.userId, params.tenantId),
      invalidateUserProfileCache(membership.userId),
    ]);

    return toScimUserResource({
      user: updated,
      role: membership.role === Role.Owner ? Role.Owner : nextRole,
    });
  });
}

export async function deleteScimUser(params: {
  tenantId: string;
  userId: string;
}): Promise<void> {
  await withSystemRlsBypass(async () => {
    const membership = await prisma.tenantMembership.findUnique({
      where: {
        tenantId_userId: {
          tenantId: params.tenantId,
          userId: params.userId,
        },
      },
    });
    if (!membership) {
      throw new SsoError("NOT_FOUND", `User ${params.userId} not found`, 404);
    }
    if (membership.role === Role.Owner) {
      throw new SsoError(
        "CANNOT_REMOVE_OWNER",
        "Cannot deprovision workspace owner via SCIM",
        409,
      );
    }

    await tenantContext.run({ tenantId: params.tenantId }, () =>
      runInTransaction(async (tx) => {
        await tx.tenantMembership.delete({ where: { id: membership.id } });
        await tx.externalUserIdentity.deleteMany({
          where: { tenantId: params.tenantId, userId: params.userId },
        });
        await tx.refreshToken.updateMany({
          where: { userId: params.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });

        await appendTamperEvidentAuditLog(tx, {
          tenantId: params.tenantId,
          userId: params.userId,
          action: "SCIM_USER_DELETED",
          model: "TenantMembership",
          recordId: membership.id,
          newData: { userId: params.userId },
        });
      }),
    );

    await Promise.all([
      invalidateMembershipCache(params.userId, params.tenantId),
      invalidateUserProfileCache(params.userId),
    ]);
  });
}

export async function listScimGroups(params: {
  tenantId: string;
}): Promise<ScimListResponse<ScimGroupResource>> {
  return withSystemRlsBypass(async () => {
    const memberships = await prisma.tenantMembership.findMany({
      where: { tenantId: params.tenantId },
      include: { user: { select: { id: true, name: true, email: true } } },
    });

    const roleBuckets = new Map<string, Array<{ id: string; name: string }>>();
    for (const role of SSO_ASSIGNABLE_ROLES) {
      roleBuckets.set(role, []);
    }
    for (const m of memberships) {
      const bucket = roleBuckets.get(m.role);
      if (bucket) {
        bucket.push({ id: m.userId, name: m.user.name || m.user.email });
      }
    }

    const resources: ScimGroupResource[] = SSO_ASSIGNABLE_ROLES.map((role) => {
      const members = roleBuckets.get(role) ?? [];
      return {
        schemas: [SCIM_GROUP_SCHEMA],
        id: role,
        displayName: `pillar-${role}`,
        members: members.map((u) => ({
          value: u.id,
          display: u.name,
          $ref: `/api/v1/scim/v2/Users/${u.id}`,
        })),
        meta: {
          resourceType: "Group",
          location: `/api/v1/scim/v2/Groups/${role}`,
        },
      };
    });

    return {
      schemas: [SCIM_LIST_SCHEMA],
      totalResults: resources.length,
      startIndex: 1,
      itemsPerPage: resources.length,
      Resources: resources,
    };
  });
}

export async function patchScimGroup(params: {
  tenantId: string;
  groupId: string;
  operations: Array<{ op: string; path?: string; value?: unknown }>;
}): Promise<ScimGroupResource> {
  const normalizedGroupId = params.groupId
    .replace(/^pillar-/, "")
    .toLowerCase();
  if (
    !(SSO_ASSIGNABLE_ROLES as readonly string[]).includes(normalizedGroupId)
  ) {
    throw new SsoError(
      "NOT_FOUND",
      `SCIM group ${params.groupId} not found`,
      404,
    );
  }
  const targetRole = normalizedGroupId as SsoAssignableRole;

  await withSystemRlsBypass(async () => {
    for (const op of params.operations) {
      const normalizedOp = op.op.toLowerCase();
      if ((op.path ?? "").toLowerCase() !== "members") continue;
      const valueList = Array.isArray(op.value) ? op.value : [];
      for (const entry of valueList) {
        const userId = (entry as { value?: string })?.value;
        if (!userId) continue;

        const membership = await prisma.tenantMembership.findUnique({
          where: {
            tenantId_userId: {
              tenantId: params.tenantId,
              userId,
            },
          },
        });
        if (!membership || membership.role === Role.Owner) continue;

        const nextRole = normalizedOp === "remove" ? Role.Member : targetRole;
        await prisma.tenantMembership.update({
          where: { id: membership.id },
          data: { role: nextRole },
        });
        await invalidateMembershipCache(userId, params.tenantId);
      }
    }
  });

  const groups = await listScimGroups({ tenantId: params.tenantId });
  const updated = groups.Resources.find((g) => g.id === targetRole);
  if (!updated) {
    throw new SsoError(
      "NOT_FOUND",
      `SCIM group ${params.groupId} not found`,
      404,
    );
  }
  return updated;
}
