-- Migration: 20261118010000_add_budget_item_revised_cost
-- Description: FIN-01 — Add revisedCost to budget_items, backfill revisedCost from estimatedCost +
--              approved change orders, and reconcile actualCost strictly from non-rejected expenses
--              to eliminate double-counting of approved change orders in actualCost.
-- Safety: Additive, idempotent, RLS-safe backfill via transaction-local app.bypass_rls.

-- 1. Add revisedCost column idempotently
ALTER TABLE "budget_items"
  ADD COLUMN IF NOT EXISTS "revisedCost" DECIMAL(15, 2) NOT NULL DEFAULT 0;

-- 2. Backfill revisedCost and reconcile actualCost under transaction-local RLS bypass
DO $$
BEGIN
  PERFORM set_config('app.bypass_rls', 'on', true);

  -- revisedCost = estimatedCost + sum(approved, non-deleted change_order_items.totalCost)
  UPDATE "budget_items" bi
  SET "revisedCost" = bi."estimatedCost" + COALESCE(co_totals."coSum", 0)
  FROM (
    SELECT
      b."id" AS "budgetItemId",
      SUM(coi."totalCost") AS "coSum"
    FROM "budget_items" b
    LEFT JOIN "change_order_items" coi
      ON coi."budgetItemId" = b."id"
      AND coi."tenantId" = b."tenantId"
      AND coi."deletedAt" IS NULL
    LEFT JOIN "change_orders" co
      ON co."id" = coi."changeOrderId"
      AND co."tenantId" = b."tenantId"
      AND co."status" = 'approved'
      AND co."deletedAt" IS NULL
    WHERE co."id" IS NOT NULL
    GROUP BY b."id"
  ) co_totals
  WHERE bi."id" = co_totals."budgetItemId";

  -- Ensure budget_items with no approved change orders initialize revisedCost = estimatedCost
  UPDATE "budget_items" bi
  SET "revisedCost" = bi."estimatedCost"
  WHERE NOT EXISTS (
    SELECT 1
    FROM "change_order_items" coi
    INNER JOIN "change_orders" co
      ON co."id" = coi."changeOrderId"
      AND co."tenantId" = bi."tenantId"
      AND co."status" = 'approved'
      AND co."deletedAt" IS NULL
    WHERE coi."budgetItemId" = bi."id"
      AND coi."tenantId" = bi."tenantId"
      AND coi."deletedAt" IS NULL
  );

  -- Reconcile actualCost strictly from non-rejected, non-deleted expenses (removing CO double-counting)
  UPDATE "budget_items" bi
  SET "actualCost" = COALESCE((
    SELECT SUM(e."amount")
    FROM "expenses" e
    WHERE e."budgetItemId" = bi."id"
      AND e."tenantId" = bi."tenantId"
      AND e."deletedAt" IS NULL
      AND e."status" <> 'rejected'
  ), 0);
END $$;
