export type NotificationDigestFrequency =
  | "immediate"
  | "daily"
  | "weekly"
  | "none";

export interface NotificationPreference {
  id: string;
  tenantId: string;
  userId: string;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  digestFrequency: NotificationDigestFrequency;
  notifyTaskAssigned: boolean;
  notifyRfiAssigned: boolean;
  notifyRfiResponse: boolean;
  notifyProjectUpdates: boolean;
  notifyBudgetAlerts: boolean;
  notifyDocumentApproval: boolean;
  notifyChangeOrder: boolean;
  notifySafetyIncident: boolean;
  notifyEquipmentStatus: boolean;
  notifySubmittalWorkflow: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type UpdateNotificationPreferenceInput = Partial<
  Omit<
    NotificationPreference,
    "id" | "tenantId" | "userId" | "createdAt" | "updatedAt"
  >
>;

export type ReplaceNotificationPreferenceInput = Omit<
  NotificationPreference,
  "id" | "tenantId" | "userId" | "createdAt" | "updatedAt"
>;

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message?: string;
  isRead: boolean;
  createdAt: string;
  link?: string;
  priority?: "low" | "normal" | "high" | "urgent";
}
