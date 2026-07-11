import { api } from "@/lib/api/core";

export interface SearchResult {
  id: string;
  type: "project" | "task" | "user";
  title: string;
  subtitle: string;
  badge?: string;
  href: string;
}

export interface SearchResponse {
  status: "success";
  data: {
    results: {
      projects: SearchResult[];
      tasks: SearchResult[];
      users: SearchResult[];
    };
    flatResults: SearchResult[];
    total: number;
  };
}

export const searchApi = {
  globalSearch: async (query: string) => {
    return api.get<SearchResponse>("/search", { params: { q: query } });
  },
};
