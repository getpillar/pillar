import { z } from "zod";

export const emailSchema = z
  .string()
  .email("Invalid email address")
  .transform((val) => val.trim().toLowerCase());

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password cannot exceed 128 characters")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one number")
  .regex(
    /[^a-zA-Z0-9]/,
    "Password must contain at least one special character",
  );

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  tenantName: z
    .string()
    .trim()
    .min(2, "Tenant name must be at least 2 characters")
    .max(100),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, "Password is required")
    .max(128, "Password cannot exceed 128 characters"),
  tenantId: z.string().uuid("Invalid tenant ID format").optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshTokenSchema = z
  .object({
    refreshToken: z.string().optional(),
    tenantId: z.string().uuid("Invalid tenant ID format").optional(),
  })
  .nullable()
  .optional();
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

export const switchTenantSchema = z.object({
  tenantId: z.string().uuid("Invalid tenant ID format"),
});
export type SwitchTenantInput = z.infer<typeof switchTenantSchema>;

export const createOrganizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Organization name must be at least 2 characters")
    .max(100, "Organization name cannot exceed 100 characters"),
});
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, "Current password is required")
    .max(128, "Password cannot exceed 128 characters"),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Reset token is required"),
  password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
