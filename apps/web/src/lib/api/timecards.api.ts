import { api } from "@/lib/api/core";
import type {
  Timecard,
  TimecardEntry,
  ClockInInput,
  ClockOutInput,
  TimecardSummary,
} from "@pillar/shared";

export const timecardApi = {
  clockIn: async (data: ClockInInput) => {
    const res = await api.post<{
      data: { timecard: Timecard; entry: TimecardEntry };
    }>("/timecards/clock-in", data);
    return res.data.data;
  },

  clockOut: async ({
    entryId,
    data,
  }: {
    entryId: string;
    data: ClockOutInput;
  }) => {
    const res = await api.post<{ data: TimecardEntry }>(
      `/timecards/clock-out/${entryId}`,
      data,
    );
    return res.data.data;
  },

  getProjectTimecards: async (projectId: string) => {
    const res = await api.get<{ data: Timecard[] }>(
      `/timecards/projects/${projectId}`,
    );
    return res.data.data;
  },

  getWeeklySummary: async (params?: { projectId?: string }) => {
    const res = await api.get<{ data: TimecardSummary[] }>(
      "/timecards/summary/weekly",
      { params },
    );
    return res.data.data;
  },
};
