export type SearchEntityType =
  | "project"
  | "task"
  | "user"
  | "rfi"
  | "submittal"
  | "document"
  | "change_order"
  | "purchase_order"
  | "vendor"
  | "subcontractor"
  | "equipment"
  | "daily_report";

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

export interface SearchQueryParams {
  q: string;
  type?: SearchEntityType | "all";
  limit?: number;
}
