-- Rebuild the Phase 3 table to add an explicit expired state while preserving
-- every existing attempt and its JSON payload.
DROP INDEX IF EXISTS idx_scenario_sessions_owner;
DROP INDEX IF EXISTS idx_scenario_sessions_one_active;

CREATE TABLE scenario_sessions_v2 (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'expired')),
  version INTEGER NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

INSERT INTO scenario_sessions_v2
  (id, owner_session_id, scenario_id, status, version, payload, created_at, updated_at, expires_at)
SELECT id, owner_session_id, scenario_id, status, version, payload, created_at, updated_at, expires_at
FROM scenario_sessions;

DROP TABLE scenario_sessions;
ALTER TABLE scenario_sessions_v2 RENAME TO scenario_sessions;

CREATE INDEX idx_scenario_sessions_owner
  ON scenario_sessions (owner_session_id, scenario_id, updated_at DESC);

CREATE UNIQUE INDEX idx_scenario_sessions_one_active_owner
  ON scenario_sessions (owner_session_id)
  WHERE status = 'active';
