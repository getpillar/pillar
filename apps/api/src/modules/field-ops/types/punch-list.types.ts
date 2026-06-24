// Punch List Types
export type PunchListCategory =
  | "general"
  | "electrical"
  | "plumbing"
  | "hvac"
  | "structural"
  | "finish"
  | "landscape"
  | "other";
export type PunchListPriority = "low" | "medium" | "high" | "critical";
export type PunchListStatus =
  | "open"
  | "in_progress"
  | "resolved"
  | "verified"
  | "wont_fix";

export interface PunchListItem {
  id: string;
  tenantId: string;
  projectId: string;
  itemNumber: string;
  title: string;
  description?: string | null;
  category: PunchListCategory;
  priority: PunchListPriority;
  status: PunchListStatus;
  location?: string | null;
  floor?: string | null;
  room?: string | null;
  drawingRef?: string | null;
  assignedToId?: string | null;
  dueDate?: Date | null;
  resolution?: string | null;
  resolvedAt?: Date | null;
  verifiedById?: string | null;
  verifiedAt?: Date | null;
  photoUrls: string[];
  notes?: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;

  // Relations
  project?: { id: string; name: string } | null;
  assignedTo?: { id: string; name: string } | null;
  verifiedBy?: { id: string; name: string } | null;
  creator?: { id: string; name: string } | null;
}
