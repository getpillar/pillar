import type { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";
import { ZodError } from "zod";
import { Prisma } from "@pillar/database";
import { serverConfig } from "@pillar/config";
import * as Sentry from "@sentry/node";

const STATUS_TO_CODE: Record<number, string> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  422: "UNPROCESSABLE_ENTITY",
  429: "TOO_MANY_REQUESTS",
  500: "INTERNAL_SERVER_ERROR",
  503: "SERVICE_UNAVAILABLE",
};

const errorHandlerAsync: FastifyPluginAsync = async (fastify) => {
  fastify.setErrorHandler((error, request, reply) => {
    request.log.error(error);
    const errStatusCode = (error as { statusCode?: number }).statusCode || 500;
    if (
      errStatusCode >= 500 ||
      !(
        error instanceof ZodError ||
        error instanceof Prisma.PrismaClientKnownRequestError
      )
    ) {
      Sentry.withScope((scope) => {
        if (request.userId) {
          scope.setUser({ id: request.userId });
        }
        if (request.tenantId) {
          scope.setTag("tenantId", request.tenantId);
        }
        const sensitiveRoutes = [
          "/auth/login",
          "/auth/register",
          "/auth/refresh",
        ];
        const isSensitive = sensitiveRoutes.some((r) =>
          request.url.includes(r),
        );
        scope.setExtra("body", isSensitive ? "[REDACTED]" : request.body);
        scope.setExtra("query", request.query);
        scope.setExtra("params", request.params);
        Sentry.captureException(error);
      });
    }

    // Handle Zod validation errors
    if (error instanceof ZodError) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Validation failed",
          details: error.flatten().fieldErrors,
        },
      });
    }

    // Handle Prisma errors
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return reply.status(409).send({
          success: false,
          error: { code: "CONFLICT", message: "Resource already exists" },
        });
      }
      if (error.code === "P2025") {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "Resource not found" },
        });
      }
      if (error.code === "P2003") {
        return reply.status(409).send({
          success: false,
          error: { code: "CONFLICT", message: "Foreign key constraint failed" },
        });
      }
      if (error.code === "P2014") {
        return reply.status(409).send({
          success: false,
          error: { code: "CONFLICT", message: "Relation violation" },
        });
      }
    }

    // Handle Fastify JWT errors and other specific fastify codes
    const err = error as Error & { statusCode?: number; code?: string };

    if (err.code && err.code.startsWith("FST_JWT_")) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Invalid or expired token" },
      });
    }

    if (err.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
      return reply.status(413).send({
        success: false,
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "Request body is too large",
        },
      });
    }

    // Handle HTTP errors from @fastify/sensible and standard error properties
    const statusCode = err.statusCode || 500;

    let message = err.message;
    // Obscure 500 errors in production
    if (statusCode >= 500 && serverConfig.isProd) {
      message = "Internal server error";
    } else if (!message && statusCode >= 500) {
      message = "Internal server error";
    }

    // eslint-disable-next-line security/detect-object-injection
    const code = STATUS_TO_CODE[statusCode] || "ERROR";

    return reply.status(statusCode).send({
      success: false,
      error: { code, message },
    });
  });
};

export const errorHandler = fp(errorHandlerAsync, {
  name: "error-handler",
});
