import {
  CreatePermitSchema,
  UpdatePermitSchema,
  ApprovePermitSchema,
  PermitQuerySchema,
  ExpiringPermitQuerySchema,
  PermitStatusSchema,
} from "@pillar/shared";
import {
  idParamSchema,
  projectIdParamSchema,
} from "@/common/schemas/common.schema.js";

export {
  CreatePermitSchema,
  UpdatePermitSchema,
  ApprovePermitSchema,
  PermitQuerySchema,
  ExpiringPermitQuerySchema,
  PermitStatusSchema,
  idParamSchema,
  projectIdParamSchema,
};

// Aliases matching module conventions
export const createPermitSchema = CreatePermitSchema;
export const updatePermitSchema = UpdatePermitSchema;
export const approvePermitSchema = ApprovePermitSchema;
export const permitQuerySchema = PermitQuerySchema;
export const expiringPermitQuerySchema = ExpiringPermitQuerySchema;
