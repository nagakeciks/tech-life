CREATE TABLE IF NOT EXISTS scenario_sessions (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'completed')),
  version INTEGER NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scenario_sessions_owner
  ON scenario_sessions (owner_session_id, scenario_id, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_scenario_sessions_one_active
  ON scenario_sessions (owner_session_id, scenario_id)
  WHERE status = 'active';
