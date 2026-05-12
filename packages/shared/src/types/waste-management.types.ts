import { z } from "zod";

export const WasteTypeSchema = z.enum([
  "construction",
  "demolition",
  "concrete",
  "wood",
  "metal",
  "drywall",
  "cardboard",
  "mixed",
  "hazardous",
  "soil",
  "other",
]);
export type WasteType = z.infer<typeof WasteTypeSchema>;

export const DisposalMethodSchema = z.enum([
  "landfill",
  "recycling",
  "donation",
  "hazardous_facility",
  "compost",
  "other",
]);
export type DisposalMethod = z.infer<typeof DisposalMethodSchema>;

export const DumpsterSizeSchema = z.enum([
  "10yd",
  "15yd",
  "20yd",
  "30yd",
  "40yd",
  "other",
]);
export type DumpsterSize = z.infer<typeof DumpsterSizeSchema>;

export const DumpsterSwapSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  projectId: z.string().uuid(),
  swapNumber: z.string(),
  swapDate: z.string(),
  haulerCompany: z.string().nullable().optional(),
  dumpsterSize: DumpsterSizeSchema,
  wasteType: WasteTypeSchema,
  disposalMethod: DisposalMethodSchema,
  estimatedTons: z.number().nullable().optional(),
  actualTons: z.number().nullable().optional(),
  cost: z.number().nullable().optional(),
  ticketNumber: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  loggedBy: z.string().uuid(),
  createdAt: z.string(),
  updatedAt: z.string(),

  // Optional relations
  logger: z
    .object({
      id: z.string(),
      name: z.string(),
    })
    .optional()
    .nullable(),
});

export type DumpsterSwap = z.infer<typeof DumpsterSwapSchema>;

export const CreateDumpsterSwapSchema = z.object({
  projectId: z.string().uuid(),
  swapDate: z.string().min(1, "Swap date is required"),
  haulerCompany: z.string().max(255).optional(),
  dumpsterSize: DumpsterSizeSchema,
  wasteType: WasteTypeSchema,
  disposalMethod: DisposalMethodSchema,
  estimatedTons: z.number().min(0).optional(),
  actualTons: z.number().min(0).optional(),
  cost: z.number().min(0).optional(),
  ticketNumber: z.string().max(100).optional(),
  location: z.string().max(255).optional(),
  notes: z.string().optional(),
});

export type CreateDumpsterSwapInput = z.infer<typeof CreateDumpsterSwapSchema>;

export const UpdateDumpsterSwapSchema = z.object({
  swapDate: z.string().optional(),
  haulerCompany: z.string().max(255).nullable().optional(),
  dumpsterSize: DumpsterSizeSchema.optional(),
  wasteType: WasteTypeSchema.optional(),
  disposalMethod: DisposalMethodSchema.optional(),
  estimatedTons: z.number().min(0).nullable().optional(),
  actualTons: z.number().min(0).nullable().optional(),
  cost: z.number().min(0).nullable().optional(),
  ticketNumber: z.string().max(100).nullable().optional(),
  location: z.string().max(255).nullable().optional(),
  notes: z.string().nullable().optional(),
});

export type UpdateDumpsterSwapInput = z.infer<typeof UpdateDumpsterSwapSchema>;
