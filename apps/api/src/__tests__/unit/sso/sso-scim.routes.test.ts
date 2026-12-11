import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { FastifyInstance, FastifyRequest } from "fastify";
import fastifyCookie from "@fastify/cookie";
import fastifyJwt from "@fastify/jwt";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { PlanTier, Role } from "@pillar/shared";

const stateStore = vi.hoisted(() => {
  const redisMap = new Map<string, string>();
  return {
    redisMap,
    currentPlanTier: "ENTERPRISE" as PlanTier,
    invalidateMembershipCache: vi.fn().mockResolvedValue(undefined),
    invalidateUserProfileCache: vi.fn().mockResolvedValue(undefined),
    txtRecords: new Map<string, string[][]>(),
    providers: [] as Array<Record<string, unknown>>,
    domains: [] as Array<Record<string, unknown>>,
    scimTokens: [] as Array<Record<string, unknown>>,
    users: [] as Array<Record<string, unknown>>,
    memberships: [] as Array<Record<string, unknown>>,
    identities: [] as Array<Record<string, unknown>>,
    refreshTokens: [] as Array<Record<string, unknown>>,
  };
});

vi.mock("node:dns", () => ({
  promises: {
    resolveTxt: vi.fn(async (host: string) => {
      const val = stateStore.txtRecords.get(host);
      if (!val) throw new Error(`ENOTFOUND ${host}`);
      return val;
    }),
  },
}));

vi.mock("@/common/redis.js", () => ({
  createRedisConnection: vi.fn(() => ({
    on: vi.fn(),
    once: vi.fn(),
    quit: vi.fn(),
    disconnect: vi.fn(),
    status: "ready",
  })),
  redis: {
    get: vi.fn(async (key: string) => stateStore.redisMap.get(key) ?? null),
    set: vi.fn(
      async (
        key: string,
        val: string,
        _ex?: string,
        _ttl?: number,
        mode?: string,
      ) => {
        if (mode === "NX" && stateStore.redisMap.has(key)) {
          return null;
        }
        stateStore.redisMap.set(key, val);
        return "OK";
      },
    ),
    del: vi.fn(async (key: string) => {
      const existed = stateStore.redisMap.delete(key);
      return existed ? 1 : 0;
    }),
  },
}));

vi.mock("@/common/queues.js", () => ({
  notificationsQueue: { add: vi.fn().mockResolvedValue({ id: "job-1" }) },
  DEFAULT_JOB_OPTIONS: {},
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/plugins/tenant.plugin.js", () => ({
  requireTenant: async (req: FastifyRequest) => {
    if (!req.tenantId) throw new Error("Missing tenantId");
  },
  requireTenantId: (req: FastifyRequest) => req.tenantId!,
  requireUserId: (req: FastifyRequest) => req.userId!,
  invalidateMembershipCache: stateStore.invalidateMembershipCache,
}));

vi.mock("@/common/services/auth-cache.service.js", () => ({
  invalidateUserProfileCache: stateStore.invalidateUserProfileCache,
}));

vi.mock("@pillar/database", () => {
  const txMock: Record<string, unknown> = {
    subscription: {
      findUnique: vi.fn(async () => ({
        planTier: stateStore.currentPlanTier,
        seatLimit: 50,
      })),
    },
    planEntitlement: {
      findMany: vi.fn(async () => []),
      findUnique: vi.fn(
        async (args: {
          where: {
            planTier_featureKey: { planTier: string; featureKey: string };
          };
        }) => ({
          isEnabled:
            args.where.planTier_featureKey.planTier === "ENTERPRISE" &&
            args.where.planTier_featureKey.featureKey === "sso",
        }),
      ),
    },
    tenant: {
      findUnique: vi.fn(
        async ({ where }: { where: { id?: string; slug?: string } }) => {
          if (
            where.slug === "acme-builders" ||
            where.id === "11111111-1111-1111-1111-111111111111"
          ) {
            return {
              id: "11111111-1111-1111-1111-111111111111",
              name: "Acme Builders",
              slug: "acme-builders",
              subscription: { planTier: stateStore.currentPlanTier },
            };
          }
          return null;
        },
      ),
    },
    ssoIdentityProvider: {
      findMany: vi.fn(async ({ where }: { where: { tenantId: string } }) =>
        stateStore.providers.filter((p) => p.tenantId === where.tenantId),
      ),
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: { id?: string; tenantId?: string; isEnabled?: boolean };
        }) =>
          stateStore.providers.find(
            (p) =>
              (!where.id || p.id === where.id) &&
              (!where.tenantId || p.tenantId === where.tenantId) &&
              (where.isEnabled === undefined ||
                p.isEnabled === where.isEnabled),
          ) ?? null,
      ),
      findUnique: vi.fn(
        async ({ where }: { where: { id: string } }) =>
          stateStore.providers.find((p) => p.id === where.id) ?? null,
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: crypto.randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        stateStore.providers.push(created);
        return created;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const item = stateStore.providers.find((p) => p.id === where.id)!;
          Object.assign(item, data, { updatedAt: new Date() });
          return item;
        },
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const idx = stateStore.providers.findIndex((p) => p.id === where.id);
        return stateStore.providers.splice(idx, 1)[0];
      }),
    },
    verifiedDomain: {
      findMany: vi.fn(async ({ where }: { where: { tenantId: string } }) =>
        stateStore.domains.filter((d) => d.tenantId === where.tenantId),
      ),
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: {
            id?: string;
            tenantId?: string;
            domain?: string;
            status?: string;
          };
        }) => {
          const dom =
            stateStore.domains.find(
              (d) =>
                (!where.id || d.id === where.id) &&
                (!where.tenantId || d.tenantId === where.tenantId) &&
                (!where.domain || d.domain === where.domain) &&
                (!where.status || d.status === where.status),
            ) ?? null;
          if (!dom) return null;
          return {
            ...dom,
            tenant: {
              id: dom.tenantId,
              name: "Acme Builders",
              slug: "acme-builders",
            },
          };
        },
      ),
      findUnique: vi.fn(
        async ({ where }: { where: { domain?: string } }) =>
          stateStore.domains.find((d) => d.domain === where.domain) ?? null,
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: crypto.randomUUID(),
          verifiedAt: null,
          lastCheckedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        stateStore.domains.push(created);
        return created;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const item = stateStore.domains.find((d) => d.id === where.id)!;
          Object.assign(item, data, { updatedAt: new Date() });
          return item;
        },
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const idx = stateStore.domains.findIndex((d) => d.id === where.id);
        return stateStore.domains.splice(idx, 1)[0];
      }),
    },
    scimToken: {
      findMany: vi.fn(async ({ where }: { where: { tenantId: string } }) =>
        stateStore.scimTokens.filter((t) => t.tenantId === where.tenantId),
      ),
      findFirst: vi.fn(
        async ({ where }: { where: { id: string; tenantId: string } }) =>
          stateStore.scimTokens.find(
            (t) => t.id === where.id && t.tenantId === where.tenantId,
          ) ?? null,
      ),
      findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
        const tok =
          stateStore.scimTokens.find((t) => t.tokenHash === where.tokenHash) ??
          null;
        if (!tok) return null;
        return {
          ...tok,
          tenant: {
            id: tok.tenantId,
            subscription: { planTier: stateStore.currentPlanTier },
          },
        };
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: crypto.randomUUID(),
          lastUsedAt: null,
          revokedAt: null,
          expiresAt: null,
          createdAt: new Date(),
          ...data,
        };
        stateStore.scimTokens.push(created);
        return created;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const item = stateStore.scimTokens.find((t) => t.id === where.id)!;
          Object.assign(item, data);
          return item;
        },
      ),
    },
    user: {
      findUnique: vi.fn(
        async ({ where }: { where: { id?: string; email?: string } }) => {
          const user =
            stateStore.users.find(
              (u) =>
                (where.id && u.id === where.id) ||
                (where.email && u.email === where.email),
            ) ?? null;
          if (!user) return null;
          const memberships = stateStore.memberships
            .filter((m) => m.userId === user.id)
            .map((m) => ({
              ...m,
              tenant: {
                id: m.tenantId,
                name: "Acme Builders",
                slug: "acme-builders",
              },
            }));
          return { ...user, memberships };
        },
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: crypto.randomUUID(),
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        stateStore.users.push(created);
        return created;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const user = stateStore.users.find((u) => u.id === where.id)!;
          Object.assign(user, data, { updatedAt: new Date() });
          return user;
        },
      ),
    },
    tenantMembership: {
      count: vi.fn(
        async ({ where }: { where: { tenantId: string } }) =>
          stateStore.memberships.filter((m) => m.tenantId === where.tenantId)
            .length,
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId: string;
            user?: { email?: string };
            userId?: string;
          };
        }) =>
          stateStore.memberships
            .filter(
              (m) =>
                m.tenantId === where.tenantId &&
                (!where.userId || m.userId === where.userId),
            )
            .map((m) => {
              const user = stateStore.users.find((u) => u.id === m.userId)!;
              const externalIdentities = stateStore.identities.filter(
                (i) =>
                  i.tenantId === where.tenantId &&
                  i.userId === m.userId &&
                  i.providerType === "scim",
              );
              return { ...m, user: { ...user, externalIdentities } };
            })
            .filter(
              (m) =>
                !where.user?.email ||
                (m.user as Record<string, unknown>).email === where.user.email,
            ),
      ),
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId_userId: { tenantId: string; userId: string } };
        }) => {
          const m =
            stateStore.memberships.find(
              (item) =>
                item.tenantId === where.tenantId_userId.tenantId &&
                item.userId === where.tenantId_userId.userId,
            ) ?? null;
          if (!m) return null;
          const user = stateStore.users.find((u) => u.id === m.userId);
          return {
            ...m,
            user: user
              ? {
                  ...user,
                  externalIdentities: stateStore.identities.filter(
                    (i) =>
                      i.tenantId === m.tenantId &&
                      i.userId === m.userId &&
                      i.providerType === "scim",
                  ),
                }
              : undefined,
          };
        },
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: crypto.randomUUID(),
          permissions: [],
          joinedAt: new Date(),
          ...data,
        };
        stateStore.memberships.push(created);
        return created;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const item = stateStore.memberships.find((m) => m.id === where.id)!;
          Object.assign(item, data);
          return item;
        },
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const idx = stateStore.memberships.findIndex((m) => m.id === where.id);
        return stateStore.memberships.splice(idx, 1)[0];
      }),
    },
    externalUserIdentity: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId_providerType_subject: {
              tenantId: string;
              providerType: string;
              subject: string;
            };
          };
        }) => {
          const key = where.tenantId_providerType_subject;
          const idRec =
            stateStore.identities.find(
              (i) =>
                i.tenantId === key.tenantId &&
                i.providerType === key.providerType &&
                i.subject === key.subject,
            ) ?? null;
          if (!idRec) return null;
          return {
            ...idRec,
            user: stateStore.users.find((u) => u.id === idRec.userId),
          };
        },
      ),
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: {
            tenantId_providerType_subject: {
              tenantId: string;
              providerType: string;
              subject: string;
            };
          };
          create: Record<string, unknown>;
          update: Record<string, unknown>;
        }) => {
          const key = where.tenantId_providerType_subject;
          const existing = stateStore.identities.find(
            (i) =>
              i.tenantId === key.tenantId &&
              i.providerType === key.providerType &&
              i.subject === key.subject,
          );
          if (existing) {
            Object.assign(existing, update);
            return existing;
          }
          const created = { id: crypto.randomUUID(), ...create };
          stateStore.identities.push(created);
          return created;
        },
      ),
      deleteMany: vi.fn(
        async ({ where }: { where: { tenantId: string; userId: string } }) => {
          stateStore.identities = stateStore.identities.filter(
            (i) =>
              !(i.tenantId === where.tenantId && i.userId === where.userId),
          );
        },
      ),
    },
    refreshToken: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const rec = { id: crypto.randomUUID(), revokedAt: null, ...data };
        stateStore.refreshTokens.push(rec);
        return rec;
      }),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    systemAuditLog: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: "audit-1" }),
    },
  };

  return {
    prisma: txMock,
    withSystemRlsBypass: async <T>(fn: () => Promise<T>) => fn(),
    runInTransaction: async <T>(fn: (tx: typeof txMock) => Promise<T>) =>
      fn(txMock),
    tenantContext: {
      run: async <T>(_ctx: unknown, fn: () => Promise<T>) => fn(),
    },
    encryptField: (v: string) => `enc:${v}`,
    decryptField: (v: string) => v.replace(/^enc:/, ""),
    appendTamperEvidentAuditLog: vi.fn().mockResolvedValue(undefined),
  };
});

import { errorHandler } from "@/plugins/error.plugin.js";
import { entitlementPlugin } from "@/plugins/entitlement.plugin.js";
import {
  scimRoutes,
  ssoAdminRoutes,
  ssoPublicRoutes,
} from "@/modules/sso/index.js";

describe("INV-01: Enterprise SSO & SCIM 2.0 Routes", () => {
  let app: FastifyInstance;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const tenantId = "11111111-1111-1111-1111-111111111111";
  const adminUserId = "22222222-2222-2222-2222-222222222222";

  beforeEach(async () => {
    vi.clearAllMocks();
    stateStore.redisMap.clear();
    stateStore.txtRecords.clear();
    stateStore.providers = [];
    stateStore.domains = [];
    stateStore.scimTokens = [];
    stateStore.users = [];
    stateStore.memberships = [];
    stateStore.identities = [];
    stateStore.refreshTokens = [];
    stateStore.currentPlanTier = PlanTier.ENTERPRISE;

    currentTenantId = tenantId;
    currentUserId = adminUserId;
    currentRole = Role.Owner;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);
    await app.register(entitlementPlugin);
    await app.register(fastifyCookie, {
      secret: "test-cookie-secret-32-chars-minimum",
    });
    await app.register(fastifyJwt, {
      secret: "test-jwt-secret-key-minimum-32-chars",
    });

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: FastifyRequest) => {
      req.tenantId = currentTenantId;
      req.userId = currentUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(ssoAdminRoutes, { prefix: "/api/v1/sso/admin" });
    await app.register(ssoPublicRoutes, { prefix: "/api/v1/sso" });
    await app.register(scimRoutes, { prefix: "/api/v1/scim/v2" });
    await app.ready();
  });

  it("blocks SSO configuration with 403 UPGRADE_REQUIRED for non-Enterprise plans", async () => {
    stateStore.currentPlanTier = PlanTier.PROFESSIONAL;

    const res = await app.inject({
      method: "GET",
      url: "/api/v1/sso/admin/providers",
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("UPGRADE_REQUIRED");
  });

  it("creates OIDC provider, verifies corporate domain DNS TXT, and discovers SSO by email", async () => {
    const createRes = await app.inject({
      method: "POST",
      url: "/api/v1/sso/admin/providers",
      payload: {
        name: "Acme Okta",
        type: "oidc",
        oidcIssuer: "https://acme.okta.com/oauth2/default",
        oidcAuthorizationEndpoint:
          "https://acme.okta.com/oauth2/default/v1/authorize",
        oidcTokenEndpoint: "https://acme.okta.com/oauth2/default/v1/token",
        oidcJwksUri: "https://acme.okta.com/oauth2/default/v1/keys",
        oidcClientId: "okta-client-1",
        oidcClientSecret: "super-secret-client-value",
        defaultRole: "member",
        groupRoleMapping: { "Okta-Admins": "admin" },
      },
    });
    expect(createRes.statusCode).toBe(201);
    const providerBody = createRes.json().data;
    expect(providerBody.hasOidcClientSecret).toBe(true);
    expect(providerBody.oidcClientSecretEncrypted).toBeUndefined();

    const domRes = await app.inject({
      method: "POST",
      url: "/api/v1/sso/admin/domains",
      payload: { domain: "acme-builders.com" },
    });
    expect(domRes.statusCode).toBe(201);
    const domain = domRes.json().data;

    // Pending domain must NOT discover SSO yet
    const preVerifyDiscover = await app.inject({
      method: "GET",
      url: "/api/v1/sso/discover?email=alice@acme-builders.com",
    });
    expect(preVerifyDiscover.statusCode).toBe(200);
    expect(preVerifyDiscover.json().data.found).toBe(false);

    // Publish DNS TXT record and verify
    stateStore.txtRecords.set(domain.txtRecordName, [[domain.txtRecordValue]]);
    const verifyRes = await app.inject({
      method: "POST",
      url: `/api/v1/sso/admin/domains/${domain.id}/verify`,
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().data.status).toBe("verified");

    const postVerifyDiscover = await app.inject({
      method: "GET",
      url: "/api/v1/sso/discover?email=alice@acme-builders.com",
    });
    expect(postVerifyDiscover.statusCode).toBe(200);
    expect(postVerifyDiscover.json().data).toMatchObject({
      found: true,
      tenantSlug: "acme-builders",
      provider: {
        id: providerBody.id,
        name: "Acme Okta",
        type: "oidc",
      },
    });
  });

  it("exchanges a valid one-time SSO code for JWT + HttpOnly cookie and rejects replay", async () => {
    const userId = "33333333-3333-3333-3333-333333333333";
    stateStore.users.push({
      id: userId,
      email: "alice@acme-builders.com",
      name: "Alice Architect",
      isActive: true,
    });
    stateStore.memberships.push({
      id: "mem-1",
      tenantId,
      userId,
      role: Role.Admin,
      permissions: [],
    });

    const code = "one-time-sso-code-value-abcdef123456";
    stateStore.redisMap.set(
      `sso:exchange:${code}`,
      JSON.stringify({
        userId,
        tenantId,
        providerId: "prov-1",
        providerType: "oidc",
      }),
    );

    const exchangeRes = await app.inject({
      method: "POST",
      url: "/api/v1/sso/exchange",
      payload: { code },
    });

    expect(exchangeRes.statusCode).toBe(200);
    expect(exchangeRes.json().data.tokens.accessToken).toBeTruthy();
    expect(exchangeRes.json().data.user.email).toBe("alice@acme-builders.com");
    expect(
      exchangeRes.cookies.some((c) => c.name === "refreshToken" && c.httpOnly),
    ).toBe(true);

    // Replay with the same code must fail 401
    const replayRes = await app.inject({
      method: "POST",
      url: "/api/v1/sso/exchange",
      payload: { code },
    });
    expect(replayRes.statusCode).toBe(401);
  });

  it("provisions, filters, deactivates (PATCH), and deletes users via SCIM 2.0 Bearer Auth", async () => {
    const tokenRes = await app.inject({
      method: "POST",
      url: "/api/v1/sso/admin/scim-tokens",
      payload: { name: "Okta SCIM Prod" },
    });
    expect(tokenRes.statusCode).toBe(201);
    const { token, plaintextToken } = tokenRes.json().data;
    expect(plaintextToken).toMatch(/^scim_live_/);

    // Reject unauthenticated SCIM request
    const unauth = await app.inject({
      method: "GET",
      url: "/api/v1/scim/v2/Users",
    });
    expect(unauth.statusCode).toBe(401);

    // Create user via SCIM POST /Users
    const createUser = await app.inject({
      method: "POST",
      url: "/api/v1/scim/v2/Users",
      headers: {
        authorization: `Bearer ${plaintextToken}`,
        "content-type": "application/scim+json",
      },
      payload: {
        externalId: "ext-001",
        userName: "scim.user@acme-builders.com",
        displayName: "Sam SCIM",
        active: true,
        roles: [{ value: "manager" }],
      },
    });
    expect(createUser.statusCode).toBe(201);
    const scimUser = createUser.json();
    expect(scimUser.userName).toBe("scim.user@acme-builders.com");
    expect(scimUser.active).toBe(true);

    // Filter user via GET /Users?filter=...
    const filterRes = await app.inject({
      method: "GET",
      url: `/api/v1/scim/v2/Users?filter=${encodeURIComponent('userName eq "scim.user@acme-builders.com"')}`,
      headers: { authorization: `Bearer ${plaintextToken}` },
    });
    expect(filterRes.statusCode).toBe(200);
    expect(filterRes.json().totalResults).toBe(1);

    // Deactivate user via PATCH /Users/:id -> revokes tokens & invalidates membership cache
    const patchRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/scim/v2/Users/${scimUser.id}`,
      headers: {
        authorization: `Bearer ${plaintextToken}`,
        "content-type": "application/scim+json",
      },
      payload: {
        Operations: [{ op: "replace", path: "active", value: false }],
      },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().active).toBe(false);
    expect(stateStore.invalidateMembershipCache).toHaveBeenCalledWith(
      scimUser.id,
      tenantId,
    );

    // Revoking token prevents subsequent SCIM calls
    const revokeRes = await app.inject({
      method: "DELETE",
      url: `/api/v1/sso/admin/scim-tokens/${token.id}`,
    });
    expect(revokeRes.statusCode).toBe(204);

    const postRevokeCall = await app.inject({
      method: "GET",
      url: "/api/v1/scim/v2/Users",
      headers: { authorization: `Bearer ${plaintextToken}` },
    });
    expect(postRevokeCall.statusCode).toBe(401);
  });
});
