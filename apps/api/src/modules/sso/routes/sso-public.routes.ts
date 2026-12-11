import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import {
  sendBadRequest,
  sendForbidden,
  sendNotFound,
  sendSuccess,
  sendUnauthorized,
} from "@/common/utils/response.util.js";
import { cookieOptions } from "@/modules/auth/routes/auth.routes.js";
import {
  oidcCallbackQuerySchema,
  providerIdParamSchema,
  samlAcsBodySchema,
  ssoDiscoverQuerySchema,
  ssoExchangeSchema,
} from "../schemas/sso.schemas.js";
import * as SsoService from "../services/sso.service.js";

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

function handleSsoPublicError(reply: FastifyReply, err: unknown) {
  if (err instanceof SsoService.SsoError) {
    if (err.statusCode === 404) {
      return sendNotFound(reply, err.message);
    }
    if (err.statusCode === 401) {
      return sendUnauthorized(reply, err.code, err.message);
    }
    if (err.statusCode === 403) {
      return sendForbidden(reply, err.code, err.message);
    }
    return sendBadRequest(reply, err.code, err.message);
  }
  throw err;
}

export const ssoPublicRoutes: FastifyPluginAsync = async (fastify) => {
  // Parse SAML 2.0 HTTP-POST ACS form bodies without requiring external @fastify/formbody
  fastify.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_req, body, done) => {
      try {
        const params = new URLSearchParams(body as string);
        const parsed = new Map<string, string>();
        for (const [k, v] of params.entries()) {
          parsed.set(k, v);
        }
        done(null, Object.fromEntries(parsed));
      } catch (err) {
        done(err as Error, undefined);
      }
    },
  );

  /**
   * GET /discover?email=... | ?slug=...
   * Discovers an enabled Enterprise SSO provider for a verified email domain or workspace slug.
   */
  fastify.get(
    "/discover",
    {
      schema: { querystring: ssoDiscoverQuerySchema },
    },
    async (request, reply) => {
      const query = ssoDiscoverQuerySchema.parse(request.query);
      const discovery = await SsoService.discoverSsoProvider(query);
      return sendSuccess(reply, discovery);
    },
  );

  /**
   * GET /oidc/:providerId/login
   * Initiates SP-initiated OIDC Authorization Code + PKCE flow.
   */
  fastify.get(
    "/oidc/:providerId/login",
    {
      schema: { params: providerIdParamSchema },
    },
    async (request, reply) => {
      const { providerId } = providerIdParamSchema.parse(request.params);
      try {
        const authUrl = await SsoService.initiateOidcLogin({
          providerId,
          apiOrigin: extractRequestOrigin(request),
        });
        const mode = (request.query as { mode?: string } | undefined)?.mode;
        if (mode === "json") {
          return sendSuccess(reply, { redirectUrl: authUrl });
        }
        return reply.redirect(authUrl);
      } catch (err) {
        return handleSsoPublicError(reply, err);
      }
    },
  );

  /**
   * GET /oidc/:providerId/callback
   * Handles IdP redirect, exchanges authorization code, verifies ID token JWKS/nonce, and issues one-time code.
   */
  fastify.get(
    "/oidc/:providerId/callback",
    {
      schema: {
        params: providerIdParamSchema,
        querystring: oidcCallbackQuerySchema,
      },
    },
    async (request, reply) => {
      const { providerId } = providerIdParamSchema.parse(request.params);
      const query = oidcCallbackQuerySchema.parse(request.query);

      if (query.error) {
        return sendUnauthorized(
          reply,
          "OIDC_PROVIDER_ERROR",
          query.error_description || query.error,
        );
      }

      if (!query.code || !query.state) {
        return sendBadRequest(
          reply,
          "OIDC_INVALID_CALLBACK",
          "Missing authorization code or state parameter",
        );
      }

      try {
        const result = await SsoService.handleOidcCallback({
          providerId,
          code: query.code,
          state: query.state,
        });
        return reply.redirect(result.redirectUrl);
      } catch (err) {
        return handleSsoPublicError(reply, err);
      }
    },
  );

  /**
   * GET /saml/:providerId/metadata.xml
   * Serves Pillar Service Provider SAML 2.0 XML metadata for IdP configuration.
   */
  fastify.get(
    "/saml/:providerId/metadata.xml",
    {
      schema: { params: providerIdParamSchema },
    },
    async (request, reply) => {
      const { providerId } = providerIdParamSchema.parse(request.params);
      try {
        const xml = await SsoService.getSamlSpMetadata({
          providerId,
          apiOrigin: extractRequestOrigin(request),
        });
        return reply
          .header("Content-Type", "application/samlmetadata+xml; charset=utf-8")
          .send(xml);
      } catch (err) {
        return handleSsoPublicError(reply, err);
      }
    },
  );

  /**
   * GET /saml/:providerId/login
   * Initiates SP-initiated SAML 2.0 HTTP-Redirect AuthnRequest flow.
   */
  fastify.get(
    "/saml/:providerId/login",
    {
      schema: { params: providerIdParamSchema },
    },
    async (request, reply) => {
      const { providerId } = providerIdParamSchema.parse(request.params);
      try {
        const result = await SsoService.initiateSamlLogin({
          providerId,
          apiOrigin: extractRequestOrigin(request),
        });
        const mode = (request.query as { mode?: string } | undefined)?.mode;
        if (mode === "json") {
          return sendSuccess(reply, { redirectUrl: result.redirectUrl });
        }
        return reply.redirect(result.redirectUrl);
      } catch (err) {
        return handleSsoPublicError(reply, err);
      }
    },
  );

  /**
   * POST /saml/:providerId/acs
   * Assertion Consumer Service (HTTP-POST binding) verifying XMLDSig, anti-XSW, and replay protection.
   */
  fastify.post(
    "/saml/:providerId/acs",
    {
      schema: {
        params: providerIdParamSchema,
        body: samlAcsBodySchema,
      },
    },
    async (request, reply) => {
      const { providerId } = providerIdParamSchema.parse(request.params);
      const body = samlAcsBodySchema.parse(request.body);
      try {
        const result = await SsoService.handleSamlAcs({
          providerId,
          samlResponse: body.SAMLResponse,
          relayState: body.RelayState,
        });
        return reply.redirect(result.redirectUrl);
      } catch (err) {
        return handleSsoPublicError(reply, err);
      }
    },
  );

  /**
   * POST /exchange
   * Exchanges a short-lived one-time SSO callback code for Pillar JWT + HttpOnly refresh token cookie.
   */
  fastify.post(
    "/exchange",
    {
      schema: { body: ssoExchangeSchema },
    },
    async (request, reply) => {
      const { code } = ssoExchangeSchema.parse(request.body);
      try {
        const result = await SsoService.exchangeSsoCode(
          code,
          fastify.jwt.sign.bind(fastify.jwt),
        );
        reply.setCookie(
          "refreshToken",
          result.tokens.refreshToken,
          cookieOptions,
        );
        return sendSuccess(reply, {
          user: {
            id: result.user.id,
            email: result.user.email,
            name: result.user.name,
            memberships: result.user.memberships.map((m) => ({
              tenantId: m.tenantId,
              tenantName: m.tenant.name,
              role: m.role,
            })),
          },
          tokens: {
            accessToken: result.tokens.accessToken,
            expiresIn: result.tokens.expiresIn,
          },
        });
      } catch (err) {
        return handleSsoPublicError(reply, err);
      }
    },
  );
};
