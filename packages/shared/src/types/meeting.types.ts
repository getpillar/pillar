export interface MeetingAttendee {
  name: string;
  company?: string;
  role?: string;
  email?: string;
  isPresent: boolean;
}

export type MeetingStatus = "draft" | "published" | "approved";

export type MeetingType =
  | "oac"
  | "progress"
  | "safety"
  | "preconstruction"
  | "coordination"
  | "other";

export interface MeetingMinutes {
  id: string;
  tenantId: string;
  projectId: string;
  meetingNumber: string;
  title: string;
  meetingType: MeetingType;
  date: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  attendees?: MeetingAttendee[] | null;
  agenda?: string;
  notes?: string;
  status: MeetingStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  creator?: { id: string; name: string };
  actionItems?: MeetingActionItem[];
}

export type ActionItemStatus =
  | "open"
  | "in_progress"
  | "completed"
  | "cancelled";
export type ActionItemPriority = "low" | "medium" | "high";

export interface MeetingActionItem {
  id: string;
  meetingId: string;
  description: string;
  assignedTo?: string;
  assigneeName?: string;
  dueDate?: string;
  status: ActionItemStatus;
  priority: ActionItemPriority;
  completedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  assignee?: { id: string; name: string };
}

export interface CreateMeetingMinutesInput {
  projectId: string;
  title: string;
  meetingType: MeetingType;
  date: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  agenda?: string;
  notes?: string;
  attendees?: MeetingAttendee[];
}

export type UpdateMeetingMinutesInput = Partial<CreateMeetingMinutesInput>;

export interface CreateMeetingActionItemInput {
  meetingId: string;
  description: string;
  assignedTo?: string;
  assigneeName?: string;
  dueDate?: string;
  status?: ActionItemStatus;
  priority?: ActionItemPriority;
  notes?: string;
}

export type UpdateMeetingActionItemInput =
  Partial<CreateMeetingActionItemInput>;
