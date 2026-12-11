import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import {
  scimCreateUserSchema,
  scimGroupIdParamSchema,
  scimListQuerySchema,
  scimPatchSchema,
  scimReplaceUserSchema,
  uuidParamSchema,
} from "../schemas/sso.schemas.js";
import * as ScimService from "../services/scim.service.js";
import { SsoError } from "../services/sso.service.js";

const SCIM_CONTENT_TYPE = "application/scim+json; charset=utf-8";
const SCIM_ERROR_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:Error";

const requestScimTenantMap = new WeakMap<FastifyRequest, string>();

function sendScimError(
  reply: FastifyReply,
  status: number,
  detail: string,
  scimType?: string,
) {
  return reply
    .status(status)
    .header("Content-Type", SCIM_CONTENT_TYPE)
    .send({
      schemas: [SCIM_ERROR_SCHEMA],
      status: String(status),
      ...(scimType ? { scimType } : {}),
      detail,
    });
}

function sendScimPayload(reply: FastifyReply, status: number, body: unknown) {
  return reply
    .status(status)
    .header("Content-Type", SCIM_CONTENT_TYPE)
    .send(body);
}

function requireScimTenantId(request: FastifyRequest): string {
  const tenantId = requestScimTenantMap.get(request);
  if (!tenantId) {
    throw new SsoError("SCIM_UNAUTHORIZED", "Missing SCIM tenant context", 401);
  }
  return tenantId;
}

export const scimRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addContentTypeParser(
    "application/scim+json",
    { parseAs: "string" },
    (_req, body, done) => {
      try {
        done(null, JSON.parse(body as string));
      } catch (err) {
        done(err as Error, undefined);
      }
    },
  );

  // Require valid SCIM 2.0 bearer token for all SCIM endpoints
  fastify.addHook("preHandler", async (request, reply) => {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return sendScimError(
        reply,
        401,
        "Missing or malformed SCIM Bearer authorization header",
      );
    }

    const rawToken = authHeader.slice(7).trim();
    if (!rawToken) {
      return sendScimError(reply, 401, "Empty SCIM Bearer token");
    }

    try {
      const auth = await ScimService.authenticateScimBearerToken(rawToken);
      requestScimTenantMap.set(request, auth.tenantId);
    } catch (err) {
      if (err instanceof SsoError) {
        return sendScimError(reply, err.statusCode, err.message);
      }
      throw err;
    }
  });

  fastify.get("/ServiceProviderConfig", async (_request, reply) => {
    return sendScimPayload(reply, 200, {
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig"],
      patch: { supported: true },
      bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
      filter: { supported: true, maxResults: 100 },
      changePassword: { supported: false },
      sort: { supported: false },
      etag: { supported: false },
      authenticationSchemes: [
        {
          type: "oauthbearertoken",
          name: "OAuth Bearer Token",
          description: "SCIM 2.0 Tenant Bearer Token authentication",
          primary: true,
        },
      ],
    });
  });

  fastify.get("/Schemas", async (_request, reply) => {
    return sendScimPayload(reply, 200, {
      schemas: ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
      totalResults: 2,
      startIndex: 1,
      itemsPerPage: 2,
      Resources: [
        {
          id: "urn:ietf:params:scim:schemas:core:2.0:User",
          name: "User",
          description: "Pillar Enterprise User Account",
        },
        {
          id: "urn:ietf:params:scim:schemas:core:2.0:Group",
          name: "Group",
          description: "Pillar Workspace Role Group",
        },
      ],
    });
  });

  fastify.get(
    "/Users",
    { schema: { querystring: scimListQuerySchema } },
    async (request, reply) => {
      const tenantId = requireScimTenantId(request);
      const query = scimListQuerySchema.parse(request.query);
      const list = await ScimService.listScimUsers({
        tenantId,
        filter: query.filter,
        startIndex: query.startIndex,
        count: query.count,
      });
      return sendScimPayload(reply, 200, list);
    },
  );

  fastify.post(
    "/Users",
    { schema: { body: scimCreateUserSchema } },
    async (request, reply) => {
      const tenantId = requireScimTenantId(request);
      const body = scimCreateUserSchema.parse(request.body);
      try {
        const user = await ScimService.createOrSyncScimUser({
          tenantId,
          input: body,
        });
        return sendScimPayload(reply, 201, user);
      } catch (err) {
        if (err instanceof SsoError) {
          return sendScimError(reply, err.statusCode, err.message);
        }
        throw err;
      }
    },
  );

  fastify.get(
    "/Users/:id",
    { schema: { params: uuidParamSchema } },
    async (request, reply) => {
      const tenantId = requireScimTenantId(request);
      const { id } = uuidParamSchema.parse(request.params);
      try {
        const user = await ScimService.getScimUser({ tenantId, userId: id });
        return sendScimPayload(reply, 200, user);
      } catch (err) {
        if (err instanceof SsoError) {
          return sendScimError(reply, err.statusCode, err.message);
        }
        throw err;
      }
    },
  );

  fastify.put(
    "/Users/:id",
    { schema: { params: uuidParamSchema, body: scimReplaceUserSchema } },
    async (request, reply) => {
      const tenantId = requireScimTenantId(request);
      uuidParamSchema.parse(request.params);
      const body = scimReplaceUserSchema.parse(request.body);
      try {
        const user = await ScimService.createOrSyncScimUser({
          tenantId,
          input: body,
        });
        return sendScimPayload(reply, 200, user);
      } catch (err) {
        if (err instanceof SsoError) {
          return sendScimError(reply, err.statusCode, err.message);
        }
        throw err;
      }
    },
  );

  fastify.patch(
    "/Users/:id",
    { schema: { params: uuidParamSchema, body: scimPatchSchema } },
    async (request, reply) => {
      const tenantId = requireScimTenantId(request);
      const { id } = uuidParamSchema.parse(request.params);
      const body = scimPatchSchema.parse(request.body);
      try {
        const user = await ScimService.patchScimUser({
          tenantId,
          userId: id,
          operations: body.Operations,
        });
        return sendScimPayload(reply, 200, user);
      } catch (err) {
        if (err instanceof SsoError) {
          return sendScimError(reply, err.statusCode, err.message);
        }
        throw err;
      }
    },
  );

  fastify.delete(
    "/Users/:id",
    { schema: { params: uuidParamSchema } },
    async (request, reply) => {
      const tenantId = requireScimTenantId(request);
      const { id } = uuidParamSchema.parse(request.params);
      try {
        await ScimService.deleteScimUser({ tenantId, userId: id });
        return reply.status(204).send();
      } catch (err) {
        if (err instanceof SsoError) {
          return sendScimError(reply, err.statusCode, err.message);
        }
        throw err;
      }
    },
  );

  fastify.get("/Groups", async (request, reply) => {
    const tenantId = requireScimTenantId(request);
    const groups = await ScimService.listScimGroups({ tenantId });
    return sendScimPayload(reply, 200, groups);
  });

  fastify.patch(
    "/Groups/:id",
    { schema: { params: scimGroupIdParamSchema, body: scimPatchSchema } },
    async (request, reply) => {
      const tenantId = requireScimTenantId(request);
      const { id } = scimGroupIdParamSchema.parse(request.params);
      const body = scimPatchSchema.parse(request.body);
      try {
        const updated = await ScimService.patchScimGroup({
          tenantId,
          groupId: id,
          operations: body.Operations,
        });
        return sendScimPayload(reply, 200, updated);
      } catch (err) {
        if (err instanceof SsoError) {
          return sendScimError(reply, err.statusCode, err.message);
        }
        throw err;
      }
    },
  );
};
