-- Migration: 20261120000000_add_timecard_entry_active_clock_in_partial_index
-- Description: REL-01 — Add partial unique index on timecard_entries to prevent TOCTOU race conditions
--              and guarantee at most one active clock-in entry per timecard.
-- Safety: Additive, CREATE UNIQUE INDEX IF NOT EXISTS, zero-downtime compatible.

CREATE UNIQUE INDEX IF NOT EXISTS "timecard_entries_active_clock_in_idx"
ON "timecard_entries" ("timecardId")
WHERE "clockOutAt" IS NULL AND "deletedAt" IS NULL;
