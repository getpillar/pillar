import { describe, it, expect } from "vitest";
import { Role, Permission } from "@pillar/shared";
import {
  createInvitationSchema,
  updateMemberSchema,
  tokenParamSchema,
  invitableRoleSchema,
} from "@/modules/invitations/schemas/invitation.schema.js";

describe("Invitation and Member Schemas", () => {
  describe("invitableRoleSchema", () => {
    it("accepts all valid member roles except Owner", () => {
      const allowedRoles = [
        Role.Admin,
        Role.Manager,
        Role.Member,
        Role.Viewer,
        Role.Client,
        "admin",
        "manager",
        "member",
        "viewer",
        "client",
      ];

      for (const role of allowedRoles) {
        expect(() => invitableRoleSchema.parse(role)).not.toThrow();
      }
    });

    it("rejects Owner role", () => {
      expect(() => invitableRoleSchema.parse(Role.Owner)).toThrow(
        /Cannot assign Owner role/,
      );
      expect(() => invitableRoleSchema.parse("owner")).toThrow(
        /Cannot assign Owner role/,
      );
    });

    it("rejects non-existent roles", () => {
      expect(() => invitableRoleSchema.parse("superadmin")).toThrow();
      expect(() => invitableRoleSchema.parse("")).toThrow();
    });
  });

  describe("createInvitationSchema", () => {
    it("accepts valid email and invitable role", () => {
      const result = createInvitationSchema.parse({
        email: "contractor@example.com",
        role: Role.Member,
      });

      expect(result.email).toBe("contractor@example.com");
      expect(result.role).toBe(Role.Member);
    });

    it("rejects invitation with Owner role", () => {
      expect(() =>
        createInvitationSchema.parse({
          email: "owner@example.com",
          role: "owner",
        }),
      ).toThrow(/Cannot assign Owner role/);
    });

    it("rejects invalid email addresses", () => {
      expect(() =>
        createInvitationSchema.parse({
          email: "not-an-email",
          role: "member",
        }),
      ).toThrow();
    });
  });

  describe("updateMemberSchema", () => {
    it("accepts valid role and permission array", () => {
      const result = updateMemberSchema.parse({
        role: Role.Manager,
        permissions: [Permission.READ_PROJECTS, Permission.MANAGE_BUDGET],
      });

      expect(result.role).toBe(Role.Manager);
      expect(result.permissions).toEqual([
        Permission.READ_PROJECTS,
        Permission.MANAGE_BUDGET,
      ]);
    });

    it("allows updating permissions without role", () => {
      const result = updateMemberSchema.parse({
        permissions: [Permission.READ_DOCUMENTS],
      });

      expect(result.role).toBeUndefined();
      expect(result.permissions).toEqual([Permission.READ_DOCUMENTS]);
    });

    it("rejects updating member role to Owner", () => {
      expect(() =>
        updateMemberSchema.parse({
          role: Role.Owner,
        }),
      ).toThrow(/Cannot assign Owner role/);
    });

    it("rejects invalid permission strings", () => {
      expect(() =>
        updateMemberSchema.parse({
          permissions: ["NOT_A_REAL_PERMISSION"],
        }),
      ).toThrow();
    });
  });

  describe("tokenParamSchema", () => {
    it("accepts valid alphanumeric tokens", () => {
      const token = "a".repeat(64);
      const result = tokenParamSchema.parse({ token });
      expect(result.token).toBe(token);
    });

    it("rejects empty token", () => {
      expect(() => tokenParamSchema.parse({ token: "   " })).toThrow(
        /Invitation token is required/,
      );
    });

    it("rejects tokens exceeding 128 characters", () => {
      expect(() => tokenParamSchema.parse({ token: "a".repeat(129) })).toThrow(
        /Invitation token is too long/,
      );
    });
  });
});
