import { storageSecurityConfig } from "./env.js";

export const appConfig = {
  features: {
    enableBim: true,
    enableErpSync: true,
  },
  limits: {
    maxUsersPerTenant: 50,
    maxStorageMb: storageSecurityConfig.maxStorageMb,
  },
};
