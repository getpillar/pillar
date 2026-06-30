import { FastifyInstance } from "fastify";
import {
  getRoutingRules,
  createRoutingRule,
  deleteRoutingRule,
} from "../services/rfi-routing.service.js";

export default async function rfiRoutingRoutes(fastify: FastifyInstance) {
  // Get all routing rules for a project
  fastify.get(
    "/:projectId/rfis/routing-rules",
    {
      schema: {
        tags: ["rfis"],
        summary: "Get Spec Section Routing Rules",
        params: {
          type: "object",
          required: ["projectId"],
          properties: {
            projectId: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = request.tenantId;

      if (!tenantId) {
        return reply.status(401).send({ error: "UNAUTHORIZED" });
      }

      const rules = await getRoutingRules(projectId, tenantId);
      return reply.send(rules);
    }
  );

  // Create or update a routing rule
  fastify.post(
    "/:projectId/rfis/routing-rules",
    {
      schema: {
        tags: ["rfis"],
        summary: "Create or Update Routing Rule",
        params: {
          type: "object",
          required: ["projectId"],
          properties: {
            projectId: { type: "string" },
          },
        },
        body: {
          type: "object",
          required: ["specSection", "assigneeId"],
          properties: {
            specSection: { type: "string" },
            assigneeId: { type: "string" },
            defaultBallInCourt: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const body = request.body as any;
      const tenantId = request.tenantId;

      if (!tenantId) {
        return reply.status(401).send({ error: "UNAUTHORIZED" });
      }

      const rule = await createRoutingRule({
        tenantId,
        projectId,
        ...body,
      });

      if (rule.error) {
        return reply.status(500).send(rule);
      }
      return reply.status(201).send(rule);
    }
  );

  // Delete a routing rule
  fastify.delete(
    "/:projectId/rfis/routing-rules/:id",
    {
      schema: {
        tags: ["rfis"],
        summary: "Delete Routing Rule",
        params: {
          type: "object",
          required: ["projectId", "id"],
          properties: {
            projectId: { type: "string" },
            id: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = request.tenantId;

      if (!tenantId) {
        return reply.status(401).send({ error: "UNAUTHORIZED" });
      }

      const result = await deleteRoutingRule(id, tenantId);
      if (result.error) {
        return reply.status(404).send(result);
      }
      return reply.send(result);
    }
  );
}
