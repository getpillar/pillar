-- Migration: 20261206000000_audit_log_immutability_and_hash_chain
-- Description: SEC-09 — Add tamper-evident SHA-256 hash-chain columns (prevHash, entryHash),
--              composite (tenantId, createdAt) index, and PostgreSQL append-only immutability trigger
--              on system_audit_logs (allowing deletion only inside verified archival transactions).

ALTER TABLE "system_audit_logs"
  ADD COLUMN IF NOT EXISTS "prevHash" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "entryHash" VARCHAR(64);

CREATE INDEX IF NOT EXISTS "system_audit_logs_tenantId_createdAt_idx"
  ON "system_audit_logs"("tenantId", "createdAt");

CREATE OR REPLACE FUNCTION prevent_system_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'system_audit_logs is append-only; UPDATE operations are prohibited (SEC-09)';
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF current_setting('app.audit_archival_prune', true) = 'on' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'system_audit_logs is immutable; DELETE requires verified archival context (SEC-09)';
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_system_audit_logs_immutable ON "system_audit_logs";

CREATE TRIGGER trg_system_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON "system_audit_logs"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_system_audit_log_mutation();

