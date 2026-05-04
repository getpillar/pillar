import { api } from "./core";

export const clientPortalApi = {
  enable: (projectId: string) =>
    api.post(`/client/projects/${projectId}/enable`),
  disable: (projectId: string) =>
    api.post(`/client/projects/${projectId}/disable`),
  regenerate: (projectId: string) =>
    api.post(`/client/projects/${projectId}/regenerate`),
};
