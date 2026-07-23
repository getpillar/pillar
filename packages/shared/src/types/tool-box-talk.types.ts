// Tool-Box Talks Library Types — Phase 8.2

export type ToolBoxTalkTopic =
  | "fall_protection"
  | "scaffolding"
  | "trenching"
  | "electrical_safety"
  | "ppe"
  | "heat_illness"
  | "cold_stress"
  | "crane_safety"
  | "confined_space"
  | "fire_prevention"
  | "housekeeping"
  | "ladder_safety"
  | "hand_tool_safety"
  | "power_tool_safety"
  | "hazard_communication"
  | "lockout_tagout"
  | "silica_exposure"
  | "noise_exposure"
  | "back_injury_prevention"
  | "struck_by_hazards"
  | "caught_in_between"
  | "custom";

export type ToolBoxTalkStatus =
  | "scheduled"
  | "in_progress"
  | "completed"
  | "cancelled";

export interface ToolBoxTalk {
  id: string;
  tenantId: string;
  projectId: string;
  talkNumber: string;
  title: string;
  topic: ToolBoxTalkTopic;
  content: string;
  durationMins: number;
  isTemplate: boolean;
  scheduledDate: Date;
  scheduledTime?: string | null;
  conductedAt?: Date | null;
  location?: string | null;
  status: ToolBoxTalkStatus;
  conductedBy?: string | null;
  conductorName?: string | null;
  notes?: string | null;
  photoUrl?: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;

  // Enriched
  attendeeCount?: number;

  // Relations
  project?: { id: string; name: string } | null;
  attendees?: ToolBoxTalkAttendee[];
}

export interface ToolBoxTalkAttendee {
  id: string;
  toolBoxTalkId: string;
  workerId?: string | null;
  attendeeName: string;
  company?: string | null;
  trade?: string | null;
  signedInAt: Date;
  signatureData?: string | null;
  acknowledged: boolean;
  createdAt: Date;
}

export interface ToolBoxTalkTemplate {
  topic: ToolBoxTalkTopic;
  title: string;
  content: string;
  durationMins: number;
}

export interface CreateToolBoxTalkInput {
  projectId: string;
  title: string;
  topic: ToolBoxTalkTopic;
  content: string;
  durationMins?: number;
  scheduledDate: string;
  scheduledTime?: string;
  location?: string;
  conductedBy?: string;
  conductorName?: string;
  notes?: string;
}

export type UpdateToolBoxTalkInput = Partial<CreateToolBoxTalkInput>;

export interface AddAttendeeInput {
  workerId?: string;
  attendeeName: string;
  company?: string;
  trade?: string;
  signatureData?: string;
  acknowledged?: boolean;
}
