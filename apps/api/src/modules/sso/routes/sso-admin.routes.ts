import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { Role } from "@pillar/shared";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import { requireEntitlement } from "@/plugins/entitlement.plugin.js";
import {
  sendBadRequest,
  sendConflict,
  sendCreated,
  sendNoContent,
  sendNotFound,
  sendSuccess,
} from "@/common/utils/response.util.js";
import {
  createScimTokenSchema,
  createSsoProviderSchema,
  createVerifiedDomainSchema,
  updateSsoProviderSchema,
  uuidParamSchema,
} from "../schemas/sso.schemas.js";
import * as SsoService from "../services/sso.service.js";
import * as ScimService from "../services/scim.service.js";

function extractRequestOrigin(request: FastifyRequest): string {
  const fwdHost = request.headers["x-forwarded-host"];
  const fwdProto = request.headers["x-forwarded-proto"];
  return SsoService.resolvePublicApiOrigin({
    protocol: request.protocol,
    host: request.headers.host,
    forwardedHost: Array.isArray(fwdHost) ? fwdHost[0] : fwdHost,
    forwardedProto: Array.isArray(fwdProto) ? fwdProto[0] : fwdProto,
  });
}

function handleSsoAdminError(reply: FastifyReply, err: unknown) {
  if (err instanceof SsoService.SsoError) {
    if (err.statusCode === 404) {
      return sendNotFound(reply, err.message);
    }
    if (err.statusCode === 409) {
      return sendConflict(reply, err.code, err.message);
    }
    return sendBadRequest(reply, err.code, err.message);
  }
  throw err;
}

export const ssoAdminRoutes: FastifyPluginAsync = async (fastify) => {
  const guard = [
    requireTenant,
    requireEntitlement("sso"),
    requireRoles([Role.Owner, Role.Admin]),
  ];

  // Identity Providers (OIDC / SAML 2.0)
  fastify.get("/providers", { preHandler: guard }, async (request, reply) => {
    const tenantId = requireTenantId(request);
    const providers = await SsoService.listSsoProviders(
      tenantId,
      extractRequestOrigin(request),
    );
    return sendSuccess(reply, providers);
  });

  fastify.post(
    "/providers",
    {
      schema: { body: createSsoProviderSchema },
      preHandler: guard,
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = createSsoProviderSchema.parse(request.body);
      try {
        const created = await SsoService.createSsoProvider({
          tenantId,
          userId,
          input: body,
          apiOrigin: extractRequestOrigin(request),
        });
        return sendCreated(reply, created);
      } catch (err) {
        return handleSsoAdminError(reply, err);
      }
    },
  );

  fastify.patch(
    "/providers/:id",
    {
      schema: {
        params: uuidParamSchema,
        body: updateSsoProviderSchema,
      },
      preHandler: guard,
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { id } = uuidParamSchema.parse(request.params);
      const body = updateSsoProviderSchema.parse(request.body);
      try {
        const updated = await SsoService.updateSsoProvider({
          tenantId,
          userId,
          providerId: id,
          input: body,
          apiOrigin: extractRequestOrigin(request),
        });
        return sendSuccess(reply, updated);
      } catch (err) {
        return handleSsoAdminError(reply, err);
      }
    },
  );

  fastify.delete(
    "/providers/:id",
    {
      schema: { params: uuidParamSchema },
      preHandler: guard,
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { id } = uuidParamSchema.parse(request.params);
      try {
        await SsoService.deleteSsoProvider({
          tenantId,
          userId,
          providerId: id,
        });
        return sendNoContent(reply);
      } catch (err) {
        return handleSsoAdminError(reply, err);
      }
    },
  );

  // Verified Corporate Domains
  fastify.get("/domains", { preHandler: guard }, async (request, reply) => {
    const tenantId = requireTenantId(request);
    const domains = await SsoService.listVerifiedDomains(tenantId);
    return sendSuccess(reply, domains);
  });

  fastify.post(
    "/domains",
    {
      schema: { body: createVerifiedDomainSchema },
      preHandler: guard,
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = createVerifiedDomainSchema.parse(request.body);
      try {
        const domain = await SsoService.createVerifiedDomain({
          tenantId,
          userId,
          domain: body.domain,
        });
        return sendCreated(reply, domain);
      } catch (err) {
        return handleSsoAdminError(reply, err);
      }
    },
  );

  fastify.post(
    "/domains/:id/verify",
    {
      schema: { params: uuidParamSchema },
      preHandler: guard,
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { id } = uuidParamSchema.parse(request.params);
      try {
        const verified = await SsoService.verifyDomainDns({
          tenantId,
          userId,
          domainId: id,
        });
        return sendSuccess(reply, verified);
      } catch (err) {
        return handleSsoAdminError(reply, err);
      }
    },
  );

  fastify.delete(
    "/domains/:id",
    {
      schema: { params: uuidParamSchema },
      preHandler: guard,
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { id } = uuidParamSchema.parse(request.params);
      try {
        await SsoService.deleteVerifiedDomain({
          tenantId,
          userId,
          domainId: id,
        });
        return sendNoContent(reply);
      } catch (err) {
        return handleSsoAdminError(reply, err);
      }
    },
  );

  // SCIM 2.0 Bearer Tokens
  fastify.get("/scim-tokens", { preHandler: guard }, async (request, reply) => {
    const tenantId = requireTenantId(request);
    const tokens = await ScimService.listScimTokens(tenantId);
    return sendSuccess(reply, tokens);
  });

  fastify.post(
    "/scim-tokens",
    {
      schema: { body: createScimTokenSchema },
      preHandler: guard,
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const body = createScimTokenSchema.parse(request.body);
      const created = await ScimService.createScimToken({
        tenantId,
        userId,
        input: body,
      });
      return sendCreated(reply, created);
    },
  );

  fastify.delete(
    "/scim-tokens/:id",
    {
      schema: { params: uuidParamSchema },
      preHandler: guard,
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const { id } = uuidParamSchema.parse(request.params);
      try {
        await ScimService.revokeScimToken({
          tenantId,
          userId,
          tokenId: id,
        });
        return sendNoContent(reply);
      } catch (err) {
        return handleSsoAdminError(reply, err);
      }
    },
  );
};
