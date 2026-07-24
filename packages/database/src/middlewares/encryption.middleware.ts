import type { PrismaMiddleware, DynamicArgs } from "./middleware.types.js";

export const encryptionMiddleware: PrismaMiddleware = async (params, next) => {
  const { model, operation, args } = params;

  if (model === "ErpConnection") {
    const { encryptField } = await import("../crypto.js");
    if (operation === "create" || operation === "update") {
      const data = args.data as DynamicArgs;
      if (data?.credentials) {
        data.credentials = encryptField(data.credentials as string);
      }
      if (data?.refreshToken) {
        data.refreshToken = encryptField(data.refreshToken as string);
      }
      if (data?.webhookSecret) {
        data.webhookSecret = encryptField(data.webhookSecret as string);
      }
    } else if (operation === "createMany" || operation === "updateMany") {
      const processData = (d: DynamicArgs) => {
        if (d.credentials)
          d.credentials = encryptField(d.credentials as string);
        if (d.refreshToken)
          d.refreshToken = encryptField(d.refreshToken as string);
        if (d.webhookSecret)
          d.webhookSecret = encryptField(d.webhookSecret as string);
      };
      if (Array.isArray(args.data)) {
        (args.data as DynamicArgs[]).forEach(processData);
      } else if (args.data) {
        processData(args.data as DynamicArgs);
      }
    }
  }

  const result = await next();

  if (model === "ErpConnection" && result) {
    const { decryptField } = await import("../crypto.js");
    const processRecord = (record: DynamicArgs) => {
      if (record?.credentials)
        record.credentials = decryptField(record.credentials as string);
      if (record?.refreshToken)
        record.refreshToken = decryptField(record.refreshToken as string);
      if (record?.webhookSecret)
        record.webhookSecret = decryptField(record.webhookSecret as string);
    };

    if (Array.isArray(result)) {
      (result as DynamicArgs[]).forEach(processRecord);
    } else {
      processRecord(result as DynamicArgs);
    }
  }

  return result;
};
