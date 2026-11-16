import { z } from "zod";

// ==========================================
// 1. Search Entity Types & Schemas
// ==========================================

export const SEARCH_ENTITY_TYPES = [
  "project",
  "task",
  "user",
  "rfi",
  "submittal",
  "document",
  "change_order",
  "purchase_order",
  "vendor",
  "subcontractor",
  "equipment",
  "daily_report",
] as const;

export const SearchEntityTypeSchema = z.enum(SEARCH_ENTITY_TYPES);
export type SearchEntityType = (typeof SEARCH_ENTITY_TYPES)[number];

export const SearchQuerySchema = z.object({
  q: z.string().min(1, "Search query cannot be empty"),
  type: SearchEntityTypeSchema.or(z.literal("all")).optional().default("all"),
  limit: z.coerce.number().int().min(1).max(50).optional().default(8),
});
export type SearchQueryOutput = z.infer<typeof SearchQuerySchema>;
export type SearchQueryInput = z.input<typeof SearchQuerySchema>;

export interface SearchQueryParams {
  q: string;
  type?: SearchEntityType | "all";
  limit?: number;
}

// ==========================================
// 2. DTO Interfaces
// ==========================================

export interface SearchResultDTO {
  id: string;
  type: SearchEntityType;
  title: string;
  subtitle: string;
  badge?: string;
  href: string;
  projectId?: string;
  projectName?: string;
}

export interface SearchGroupedResultsDTO {
  projects: SearchResultDTO[];
  tasks: SearchResultDTO[];
  users: SearchResultDTO[];
  rfis: SearchResultDTO[];
  submittals: SearchResultDTO[];
  documents: SearchResultDTO[];
  changeOrders: SearchResultDTO[];
  purchaseOrders: SearchResultDTO[];
  vendors: SearchResultDTO[];
  subcontractors: SearchResultDTO[];
  equipment: SearchResultDTO[];
  dailyReports: SearchResultDTO[];
}

export interface SearchResponseDTO {
  results: SearchGroupedResultsDTO;
  flatResults: SearchResultDTO[];
  total: number;
}
