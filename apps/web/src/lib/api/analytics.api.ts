import { api } from "./core";

export const analyticsApi = {
  getSummary: async () => {
    return api.get("/analytics/summary");
  },
};
