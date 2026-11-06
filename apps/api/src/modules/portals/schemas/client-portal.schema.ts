import { z } from "zod";
import {
  ClientPortalPhotosQuerySchema,
  ClientPortalUpdatesQuerySchema,
} from "@pillar/shared";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";

export const tokenParamSchema = z.object({
  token: z.string().min(1, "Access token is required"),
});
export type TokenParam = z.infer<typeof tokenParamSchema>;

export const clientPortalPhotosQuerySchema = ClientPortalPhotosQuerySchema;
export type ClientPortalPhotosQuery = z.infer<
  typeof clientPortalPhotosQuerySchema
>;

export const clientPortalUpdatesQuerySchema = ClientPortalUpdatesQuerySchema;
export type ClientPortalUpdatesQuery = z.infer<
  typeof clientPortalUpdatesQuerySchema
>;

export { projectIdParamSchema };
