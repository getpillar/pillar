import fp from "fastify-plugin";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { jsonSchemaTransform } from "fastify-type-provider-zod";

export const swaggerPlugin = fp(async (fastify) => {
  // Register Swagger (OpenAPI spec generator)
  await fastify.register(swagger, {
    openapi: {
      info: {
        title: "Pillar API",
        description: "REST API documentation for Pillar",
        version: "1.0.0",
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "JWT",
          },
        },
      },
      // Apply bearer auth to all routes by default
      security: [{ bearerAuth: [] }],
    },
    // Required to transform Zod schemas into OpenAPI schemas
    transform: jsonSchemaTransform,
  });

  // Register Swagger UI
  await fastify.register(swaggerUi, {
    routePrefix: "/api/docs",
    uiConfig: {
      docExpansion: "list",
      deepLinking: false,
    },
    staticCSP: true,
    transformStaticCSP: (header) => header,
  });
});
