import { z } from "zod";

export const createInvitationSchema = z.object({
  email: z.string().email(),
  role: z.enum(["admin", "manager", "member", "viewer", "client"]),
});

export const acceptInvitationSchema = z.object({
  name: z.string().min(2).optional(),
  password: z.string().min(8).optional(),
});

export const updateMemberSchema = z.object({
  role: z.enum(["admin", "manager", "member", "viewer", "client"]).optional(),
  permissions: z.array(z.string()).optional(),
});

export type CreateInvitationDTO = z.infer<typeof createInvitationSchema>;
export type AcceptInvitationDTO = z.infer<typeof acceptInvitationSchema>;
export type UpdateMemberDTO = z.infer<typeof updateMemberSchema>;
