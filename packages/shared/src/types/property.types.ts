import { z } from "zod";

export type TowerType = "residential" | "commercial" | "mixed";
export type TowerStatus = "planning" | "under_construction" | "completed";

export type FloorType = "podium" | "typical" | "penthouse" | "basement";
export type FloorStatus = "planning" | "under_construction" | "completed";

export type UnitType = "1BHK" | "2BHK" | "3BHK" | "shop" | "office";
export type UnitStatus = "available" | "booked" | "sold" | "blocked";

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

export const CreateTowerSchema = z.object({
  name: z.string().min(1).max(100),
  code: z.string().optional(),
  description: z.string().optional(),
  totalFloors: z.number().int().min(1).max(200),
  type: z
    .enum(["residential", "commercial", "mixed"])
    .default("residential")
    .optional(),
  status: z
    .enum(["planning", "under_construction", "completed"])
    .default("planning")
    .optional(),
});
export type CreateTowerInput = z.infer<typeof CreateTowerSchema>;

export const UpdateTowerSchema = CreateTowerSchema.partial();
export type UpdateTowerInput = z.infer<typeof UpdateTowerSchema>;

export const CreateFloorSchema = z.object({
  floorNumber: z.number().int(),
  name: z.string().optional(),
  type: z
    .enum(["podium", "typical", "penthouse", "basement"])
    .default("typical")
    .optional(),
  status: z
    .enum(["planning", "under_construction", "completed"])
    .default("planning")
    .optional(),
});
export type CreateFloorInput = z.infer<typeof CreateFloorSchema>;

export const UpdateFloorSchema = CreateFloorSchema.partial();
export type UpdateFloorInput = z.infer<typeof UpdateFloorSchema>;

export const CreateUnitSchema = z.object({
  unitNumber: z.string().min(1).max(50),
  unitType: z.string().default("2BHK"),
  carpetArea: z.number().optional(),
  builtUpArea: z.number().optional(),
  superBuiltUpArea: z.number().optional(),
  totalArea: z.number().optional(),
  facingDirection: z.string().optional(),
  facing: z.string().optional(),
  status: z.string().default("available"),
  basePrice: z.number().optional(),
  premiums: z.any().optional(),
});
export type CreateUnitInput = z.infer<typeof CreateUnitSchema>;

export const UpdateUnitSchema = CreateUnitSchema.partial();
export type UpdateUnitInput = z.infer<typeof UpdateUnitSchema>;

export const CreateUnitPricingSchema = z.object({
  component: z.string().min(1).max(100),
  amount: z.number(),
  isEditable: z.boolean().default(true),
});
export type CreateUnitPricingInput = z.infer<typeof CreateUnitPricingSchema>;

export const UpdateUnitPricingSchema = CreateUnitPricingSchema.partial();
export type UpdateUnitPricingInput = z.infer<typeof UpdateUnitPricingSchema>;

export const GenerateTowerSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(["residential", "commercial", "mixed"]).default("residential"),
  totalFloors: z.number().int().min(1).max(200),
  unitsPerFloor: z.number().int().min(1).max(100),
  unitType: z.enum(["1BHK", "2BHK", "3BHK", "shop", "office"]).default("2BHK"),
  basePrice: z.number().optional(),
});
export type GenerateTowerInput = z.infer<typeof GenerateTowerSchema>;
