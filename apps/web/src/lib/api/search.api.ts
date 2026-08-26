import { api } from "@/lib/api/core";
import type {
  SearchResultDTO,
  SearchResponseDTO,
  SearchQueryParams,
  SearchEntityType,
} from "@pillar/shared";

// Backward compatibility alias
export type SearchResult = SearchResultDTO;

export interface SearchResponse {
  status: "success";
  data: SearchResponseDTO;
}

export const searchApi = {
  globalSearch: async (
    query: string,
    options?: { type?: SearchEntityType | "all"; limit?: number },
  ) => {
    const params: SearchQueryParams = {
      q: query,
      type: options?.type || "all",
      limit: options?.limit,
    };
    return api.get<SearchResponse>("/search", { params });
  },
};
