import { z } from "zod";

export const createConnectionSchema = z.object({
  provider: z.enum([
    "quickbooks_online",
    "sage_300",
    "procore",
    "xero",
    "custom",
  ]),
  displayName: z.string().min(1),
});

export type CreateConnectionDTO = z.infer<typeof createConnectionSchema>;
