import type { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";
import { ZodError } from "zod";
import { Prisma } from "@pillar/database";
import { serverConfig } from "@pillar/config";
import * as Sentry from "@sentry/node";
import { AppError } from "@/common/errors.js";
import {
  sendBadRequest,
  sendConflict,
  sendNotFound,
  sendUnauthorized,
  sendPayloadTooLarge,
} from "@/common/utils/response.util.js";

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

interface FastifyErrorWithStatus extends Error {
  statusCode?: number;
  code?: string;
}

const errorHandlerAsync: FastifyPluginAsync = async (fastify) => {
  fastify.setErrorHandler((error, request, reply) => {
    request.log.error(error);
    const err = error as FastifyErrorWithStatus;
    const errStatusCode = err.statusCode || 500;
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

    // Handle application errors
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        success: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      });
    }

    // Handle Zod validation errors
    if (error instanceof ZodError) {
      return sendBadRequest(
        reply,
        "VALIDATION_ERROR",
        "Validation failed",
        error.flatten().fieldErrors,
      );
    }

    // Handle Prisma errors
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return sendConflict(reply, "CONFLICT", "Resource already exists");
      }
      if (error.code === "P2025") {
        return sendNotFound(reply, "Resource");
      }
      if (error.code === "P2003") {
        return sendConflict(reply, "CONFLICT", "Foreign key constraint failed");
      }
      if (error.code === "P2014") {
        return sendConflict(reply, "CONFLICT", "Relation violation");
      }
    }

    if (err.code && err.code.startsWith("FST_JWT_")) {
      return sendUnauthorized(
        reply,
        "UNAUTHORIZED",
        "Invalid or expired token",
      );
    }

    if (err.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
      return sendPayloadTooLarge(
        reply,
        "PAYLOAD_TOO_LARGE",
        "Request body is too large",
      );
    }

    // Handle HTTP errors from @fastify/sensible and standard error properties
    const statusCode = err.statusCode || 500;

    let message = err.message;
    // Obscure 500+ errors in all non-development environments (production, staging, test, etc.)
    const isDevelopment =
      (process.env.NODE_ENV === "development" || serverConfig.isDev) &&
      !serverConfig.isProd &&
      !serverConfig.isStaging &&
      process.env.NODE_ENV !== "production" &&
      process.env.NODE_ENV !== "staging";

    if (statusCode >= 500 && !isDevelopment) {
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
