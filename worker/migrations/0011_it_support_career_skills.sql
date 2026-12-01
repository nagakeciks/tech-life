-- Expand the trusted career reward ledger for the Phase 7.1 IT Support skill set.
-- SQLite cannot alter a CHECK constraint in place, so rebuild the table while
-- preserving every existing reward record and its uniqueness guarantees.
CREATE TABLE career_reward_ledger_v2 (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  employment_id TEXT NOT NULL REFERENCES employment_records(id),
  scenario_session_id TEXT NOT NULL UNIQUE REFERENCES scenario_sessions(id),
  scenario_id TEXT NOT NULL,
  skill_id TEXT NOT NULL CHECK (skill_id IN (
    'csharp-dotnet',
    'aspnet-core',
    'database-ef-core',
    'devops',
    'hardware-endpoints',
    'operating-systems-troubleshooting',
    'networking',
    'identity-access',
    'microsoft-365-collaboration',
    'security-incident-response',
    'it-operations-automation'
  )),
  career_xp INTEGER NOT NULL CHECK (career_xp >= 0),
  skill_xp INTEGER NOT NULL CHECK (skill_xp >= 0),
  performance_rating INTEGER NOT NULL CHECK (performance_rating BETWEEN 0 AND 100),
  policy_version TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (owner_session_id, employment_id, scenario_id)
);

INSERT INTO career_reward_ledger_v2 (
  id, owner_session_id, employment_id, scenario_session_id, scenario_id, skill_id,
  career_xp, skill_xp, performance_rating, policy_version, payload, created_at
)
SELECT
  id, owner_session_id, employment_id, scenario_session_id, scenario_id, skill_id,
  career_xp, skill_xp, performance_rating, policy_version, payload, created_at
FROM career_reward_ledger;

DROP TABLE career_reward_ledger;
ALTER TABLE career_reward_ledger_v2 RENAME TO career_reward_ledger;

CREATE INDEX idx_career_reward_owner
  ON career_reward_ledger (owner_session_id, created_at DESC);
CREATE INDEX idx_career_reward_employment
  ON career_reward_ledger (owner_session_id, employment_id, created_at DESC);
CREATE INDEX idx_career_reward_skill
  ON career_reward_ledger (owner_session_id, skill_id, created_at DESC);
