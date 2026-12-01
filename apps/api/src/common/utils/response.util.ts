import type { FastifyReply } from "fastify";

export const sendSuccess = <T>(reply: FastifyReply, data: T, status = 200) =>
  reply.status(status).send({ success: true as const, data });

export const sendCreated = <T>(reply: FastifyReply, data: T) =>
  sendSuccess(reply, data, 201);

export const sendAccepted = <T>(reply: FastifyReply, data: T) =>
  sendSuccess(reply, data, 202);

export const sendNotFound = (reply: FastifyReply, resource?: string) =>
  reply.status(404).send({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: resource ? `${resource} not found` : "Resource not found",
    },
  });

export const sendBadRequest = (
  reply: FastifyReply,
  code: string,
  message: string,
  details?: unknown,
) => {
  return reply.status(400).send({
    success: false,
    error: { code, message, ...(details ? { details } : {}) },
  });
};

export const sendUnauthorized = (
  reply: FastifyReply,
  code: string,
  message: string,
) => {
  return reply.status(401).send({
    success: false,
    error: { code, message },
  });
};

export const sendForbidden = (
  reply: FastifyReply,
  code: string,
  message: string,
) => {
  return reply.status(403).send({
    success: false,
    error: { code, message },
  });
};

export const sendConflict = (
  reply: FastifyReply,
  code: string,
  message: string,
  details?: unknown,
) => {
  return reply.status(409).send({
    success: false,
    error: { code, message, ...(details ? { details } : {}) },
  });
};

export const sendTooManyRequests = (
  reply: FastifyReply,
  code: string,
  message: string,
) => {
  return reply.status(429).send({
    success: false,
    error: { code, message },
  });
};

export const sendPayloadTooLarge = (
  reply: FastifyReply,
  code: string,
  message: string,
) => {
  return reply.status(413).send({
    success: false,
    error: { code, message },
  });
};

export const sendInternalError = (
  reply: FastifyReply,
  code: string,
  message: string,
) => {
  return reply.status(500).send({
    success: false,
    error: { code, message },
  });
};

export const sendServiceUnavailable = (
  reply: FastifyReply,
  code: string,
  message: string,
) => {
  return reply.status(503).send({
    success: false,
    error: { code, message },
  });
};

export const sendNoContent = (reply: FastifyReply) => {
  return reply.status(204).send();
};
