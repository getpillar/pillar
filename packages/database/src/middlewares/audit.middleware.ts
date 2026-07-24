import type { PrismaMiddleware, DynamicPrisma } from "./middleware.types.js";

export const auditMiddleware: PrismaMiddleware = async (params, next) => {
  const { model, operation, args, context } = params;
  const {
    tenantId,
    userId,
    tx,
    basePrisma,
    tenantModels,
    softDeletableModels,
    dbLogger,
  } = context;

  let oldData: Record<string, unknown> | null = null;
  const isMutation = ["create", "update", "delete"].includes(operation);
  const isAuditable =
    tenantId && model !== "SystemAuditLog" && model !== "ActivityLog";

  if (isAuditable && isMutation && ["update", "delete"].includes(operation)) {
    const whereArgs = args.where as Record<string, unknown>;
    if (whereArgs?.id) {
      try {
        const auditWhere: Record<string, unknown> = { id: whereArgs.id };
        if (tenantId && tenantModels.includes(model)) {
          auditWhere.tenantId = tenantId;
        }
        if (softDeletableModels.includes(model)) {
          auditWhere.deletedAt = null;
        }

        const currentClient = tx || basePrisma;
        const delegateKey = model.charAt(0).toLowerCase() + model.slice(1);

        // eslint-disable-next-line security/detect-object-injection
        const delegate = (currentClient as unknown as DynamicPrisma)[
          delegateKey
        ];
        oldData = (await delegate?.findFirst({
          where: auditWhere,
        })) as Record<string, unknown> | null;
      } catch (e) {
        dbLogger.error(`Audit log pre-fetch failed for ${model}`, e);
      }
    }
  }

  const result = await next();

  if (isAuditable && isMutation) {
    try {
      let newData: Record<string, unknown> | null = null;
      let recordId = "bulk";

      if (["create", "update"].includes(operation)) {
        newData = result as Record<string, unknown> | null;
        recordId = (newData?.id as string) || "unknown";
      } else if (operation === "delete") {
        const where = args.where as Record<string, unknown>;
        recordId =
          (oldData?.id as string) || (where?.id as string) || "unknown";
      }

      const auditModel = (basePrisma as unknown as DynamicPrisma)
        .systemAuditLog;
      if (auditModel && auditModel.create) {
        auditModel
          .create({
            data: {
              tenantId,
              userId: userId || null,
              action: operation,
              model,
              recordId,
              oldData: oldData ? JSON.parse(JSON.stringify(oldData)) : null,
              newData: newData ? JSON.parse(JSON.stringify(newData)) : null,
            },
          })
          .catch((e: unknown) =>
            dbLogger.error("Audit log failed to write:", e),
          );
      }
    } catch (e) {
      dbLogger.error(`Audit log post-processing failed for ${model}`, e);
    }
  }

  return result;
};
