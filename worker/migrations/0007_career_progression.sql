-- Existing sessions predate trusted career/lab provenance. Keep them as legacy
-- and do not silently grant rewards or invent an employment association.
ALTER TABLE scenario_sessions ADD COLUMN source TEXT NOT NULL DEFAULT 'legacy'
  CHECK (source IN ('career', 'development', 'legacy'));
ALTER TABLE scenario_sessions ADD COLUMN employment_id TEXT;

CREATE INDEX idx_scenario_sessions_employment
  ON scenario_sessions (owner_session_id, employment_id, updated_at DESC);

CREATE TABLE career_reward_ledger (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  employment_id TEXT NOT NULL REFERENCES employment_records(id),
  scenario_session_id TEXT NOT NULL UNIQUE REFERENCES scenario_sessions(id),
  scenario_id TEXT NOT NULL,
  skill_id TEXT NOT NULL CHECK (skill_id IN ('csharp-dotnet', 'aspnet-core', 'database-ef-core', 'devops')),
  career_xp INTEGER NOT NULL CHECK (career_xp >= 0),
  skill_xp INTEGER NOT NULL CHECK (skill_xp >= 0),
  performance_rating INTEGER NOT NULL CHECK (performance_rating BETWEEN 0 AND 100),
  policy_version TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (owner_session_id, employment_id, scenario_id)
);

CREATE INDEX idx_career_reward_owner
  ON career_reward_ledger (owner_session_id, created_at DESC);
CREATE INDEX idx_career_reward_employment
  ON career_reward_ledger (owner_session_id, employment_id, created_at DESC);
CREATE INDEX idx_career_reward_skill
  ON career_reward_ledger (owner_session_id, skill_id, created_at DESC);
