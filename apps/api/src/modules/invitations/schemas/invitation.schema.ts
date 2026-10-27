import { z } from "zod";
import { Permission } from "@pillar/shared";

export const createInvitationSchema = z.object({
  email: z.string().email(),
  role: z.enum(["admin", "manager", "member", "viewer", "client"]),
});

export const acceptInvitationSchema = z.object({
  name: z.string().min(2).optional(),
  password: z.string().min(8).optional(),
});

export const tokenParamSchema = z.object({
  token: z
    .string()
    .trim()
    .min(1, "Invitation token is required")
    .max(128, "Invitation token is too long"),
});

export const updateMemberSchema = z.object({
  role: z.enum(["admin", "manager", "member", "viewer", "client"]).optional(),
  permissions: z.array(z.nativeEnum(Permission)).optional(),
});

export type CreateInvitationDTO = z.infer<typeof createInvitationSchema>;
export type AcceptInvitationDTO = z.infer<typeof acceptInvitationSchema>;
export type TokenParamDTO = z.infer<typeof tokenParamSchema>;
export type UpdateMemberDTO = z.infer<typeof updateMemberSchema>;
