-- Additive migration: day_templates, daily_plan_24h, and linked_project_id on hourly_time_entries
ALTER TABLE hourly_time_entries
  ADD COLUMN IF NOT EXISTS linked_project_id uuid REFERENCES projects(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS hourly_time_entries_user_project_date_idx
  ON hourly_time_entries (user_id, linked_project_id, entry_date);

CREATE TABLE IF NOT EXISTS day_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  blocks_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS day_templates_user_idx
  ON day_templates (user_id);

CREATE TABLE IF NOT EXISTS daily_plan_24h (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_date text NOT NULL,
  template_id uuid REFERENCES day_templates(id) ON DELETE SET NULL,
  template_name text NOT NULL DEFAULT '',
  blocks_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS daily_plan_24h_user_date_uq
  ON daily_plan_24h (user_id, plan_date);

CREATE INDEX IF NOT EXISTS daily_plan_24h_user_idx
  ON daily_plan_24h (user_id);
