import { z } from "zod";

export const TowerTypeSchema = z.enum(["residential", "commercial", "mixed"]);
export type TowerType = z.infer<typeof TowerTypeSchema>;

export const TowerStatusSchema = z.enum([
  "planning",
  "under_construction",
  "completed",
]);
export type TowerStatus = z.infer<typeof TowerStatusSchema>;

export const FloorTypeSchema = z.enum([
  "podium",
  "typical",
  "penthouse",
  "basement",
]);
export type FloorType = z.infer<typeof FloorTypeSchema>;

export const FloorStatusSchema = z.enum([
  "planning",
  "under_construction",
  "completed",
]);
export type FloorStatus = z.infer<typeof FloorStatusSchema>;

export const UnitTypeSchema = z.enum([
  "1BHK",
  "2BHK",
  "3BHK",
  "shop",
  "office",
]);
export type UnitType = z.infer<typeof UnitTypeSchema> | string;

export const UnitStatusSchema = z.enum([
  "available",
  "booked",
  "reserved",
  "sold",
  "blocked",
]);
export type UnitStatus = z.infer<typeof UnitStatusSchema> | string;

export interface Tower {
  id: string;
  tenantId: string;
  projectId: string;
  name: string;
  totalFloors: number;
  type: TowerType;
  status: TowerStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface Floor {
  id: string;
  tenantId: string;
  towerId: string;
  floorNumber: number;
  type: FloorType;
  status: FloorStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface UnitPricing {
  id: string;
  tenantId: string;
  unitId: string;
  component: string;
  amount: number;
  isEditable: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Unit {
  id: string;
  tenantId: string;
  floorId: string;
  unitNumber: string;
  unitType: UnitType;
  carpetArea?: number | null;
  builtUpArea?: number | null;
  superBuiltUpArea?: number | null;
  facingDirection?: string | null;
  status: UnitStatus;
  basePrice?: number | null;
  premiums: Record<string, number>;
  createdAt: Date;
  updatedAt: Date;
  pricing?: UnitPricing[];
}

// --- Parameter Schemas ---

export const TowerIdParamSchema = z.object({
  towerId: z.string().uuid("Invalid tower ID"),
});
export type TowerIdParam = z.infer<typeof TowerIdParamSchema>;

export const FloorIdParamSchema = z.object({
  floorId: z.string().uuid("Invalid floor ID"),
});
export type FloorIdParam = z.infer<typeof FloorIdParamSchema>;

export const UnitIdParamSchema = z.object({
  unitId: z.string().uuid("Invalid unit ID"),
});
export type UnitIdParam = z.infer<typeof UnitIdParamSchema>;

// --- Request Body & Mutation Schemas ---

export const CreateTowerSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  code: z.string().optional(),
  description: z.string().optional(),
  totalFloors: z.number().int().min(1).max(200),
  type: TowerTypeSchema.default("residential").optional(),
  status: TowerStatusSchema.default("planning").optional(),
});
export type CreateTowerInput = z.infer<typeof CreateTowerSchema>;

export const UpdateTowerSchema = CreateTowerSchema.partial();
export type UpdateTowerInput = z.infer<typeof UpdateTowerSchema>;

export const CreateFloorSchema = z.object({
  floorNumber: z.number().int(),
  name: z.string().optional(),
  type: FloorTypeSchema.default("typical").optional(),
  status: FloorStatusSchema.default("planning").optional(),
});
export type CreateFloorInput = z.infer<typeof CreateFloorSchema>;

export const UpdateFloorSchema = CreateFloorSchema.partial();
export type UpdateFloorInput = z.infer<typeof UpdateFloorSchema>;

export const BulkCreateFloorsSchema = z.array(CreateFloorSchema);
export type BulkCreateFloorsInput = z.infer<typeof BulkCreateFloorsSchema>;

export const CreateUnitSchema = z.object({
  unitNumber: z.string().min(1, "Unit number is required").max(50),
  unitType: z.string().default("2BHK"),
  carpetArea: z.number().optional(),
  builtUpArea: z.number().optional(),
  superBuiltUpArea: z.number().optional(),
  totalArea: z.number().optional(),
  facingDirection: z.string().optional(),
  facing: z.string().optional(),
  status: UnitStatusSchema.or(z.string()).default("available").optional(),
  basePrice: z.number().optional(),
  premiums: z.any().optional(),
});
export type CreateUnitInput = z.infer<typeof CreateUnitSchema>;

export const UpdateUnitSchema = CreateUnitSchema.partial();
export type UpdateUnitInput = z.infer<typeof UpdateUnitSchema>;

export const BulkCreateUnitsSchema = z.array(CreateUnitSchema);
export type BulkCreateUnitsInput = z.infer<typeof BulkCreateUnitsSchema>;

export const CreateUnitPricingSchema = z.object({
  component: z.string().min(1, "Component name is required").max(100),
  amount: z.number(),
  isEditable: z.boolean().default(true),
});
export type CreateUnitPricingInput = z.infer<typeof CreateUnitPricingSchema>;

export const UpdateUnitPricingSchema = CreateUnitPricingSchema.partial();
export type UpdateUnitPricingInput = z.infer<typeof UpdateUnitPricingSchema>;

export const GenerateTowerSchema = z.object({
  name: z.string().min(1, "Tower name is required").max(100),
  type: TowerTypeSchema.default("residential"),
  totalFloors: z.number().int().min(1).max(200),
  unitsPerFloor: z.number().int().min(1).max(100),
  unitType: z.enum(["1BHK", "2BHK", "3BHK", "shop", "office"]).default("2BHK"),
  basePrice: z.number().optional(),
});
export type GenerateTowerInput = z.infer<typeof GenerateTowerSchema>;

// --- Query Schemas ---

export const TowerQuerySchema = z.object({
  status: TowerStatusSchema.optional(),
  type: TowerTypeSchema.optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50).optional(),
});
export type TowerQuery = z.infer<typeof TowerQuerySchema>;

export const FloorQuerySchema = z.object({
  status: FloorStatusSchema.optional(),
  type: FloorTypeSchema.optional(),
});
export type FloorQuery = z.infer<typeof FloorQuerySchema>;

export const UnitQuerySchema = z.object({
  unitType: z.string().optional(),
  status: UnitStatusSchema.or(z.string()).optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50).optional(),
});
export type UnitQuery = z.infer<typeof UnitQuerySchema>;

export const UnitAvailabilityQuerySchema = z.object({
  towerId: z.string().uuid("Invalid tower ID").optional(),
  unitType: z.string().optional(),
  status: UnitStatusSchema.or(z.string()).optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50).optional(),
});
export type UnitAvailabilityQuery = z.infer<typeof UnitAvailabilityQuerySchema>;
