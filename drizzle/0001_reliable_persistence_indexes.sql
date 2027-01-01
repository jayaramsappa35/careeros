-- Migration: 0001_reliable_persistence_indexes.sql
-- Purpose: Non-destructive user-scoped composite indexes & unique constraints
--          for reliable idempotency, deduplication, and fast automated-activity aggregation.
-- Safety: Strictly additive (IF NOT EXISTS). Never drops or alters existing user rows.

CREATE INDEX IF NOT EXISTS "activities_user_source_date_idx"
  ON "activities" USING btree ("user_id", "is_self_reported", "activity_date");

CREATE UNIQUE INDEX IF NOT EXISTS "activities_user_draft_uq"
  ON "activities" USING btree ("user_id", "client_draft_id");

CREATE INDEX IF NOT EXISTS "hourly_time_entries_user_source_date_idx"
  ON "hourly_time_entries" USING btree ("user_id", "source", "entry_date");

CREATE UNIQUE INDEX IF NOT EXISTS "hourly_time_entries_user_mut_uq"
  ON "hourly_time_entries" USING btree ("user_id", "client_mutation_id");

CREATE INDEX IF NOT EXISTS "development_events_user_ws_date_idx"
  ON "development_events" USING btree ("user_id", "workspace_id", "event_date");

CREATE INDEX IF NOT EXISTS "development_events_user_type_date_idx"
  ON "development_events" USING btree ("user_id", "event_type", "event_date");

CREATE UNIQUE INDEX IF NOT EXISTS "development_events_user_uid_uq"
  ON "development_events" USING btree ("user_id", "event_uid");

CREATE UNIQUE INDEX IF NOT EXISTS "development_sessions_user_uid_uq"
  ON "development_sessions" USING btree ("user_id", "session_uid");
