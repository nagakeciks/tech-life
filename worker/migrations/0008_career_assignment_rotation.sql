CREATE TABLE career_assignments (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  employment_id TEXT NOT NULL REFERENCES employment_records(id),
  company_id TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('beginner', 'intermediate')),
  status TEXT NOT NULL CHECK (status IN ('offered', 'accepted', 'in_progress', 'completed', 'not_completed', 'cancelled')),
  sequence INTEGER NOT NULL CHECK (sequence >= 0),
  scenario_session_id TEXT UNIQUE REFERENCES scenario_sessions(id),
  payload TEXT NOT NULL,
  offered_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_session_id, scenario_id),
  UNIQUE (owner_session_id, sequence)
);

CREATE UNIQUE INDEX idx_career_assignment_one_current
  ON career_assignments (owner_session_id)
  WHERE status IN ('offered', 'accepted', 'in_progress');
CREATE INDEX idx_career_assignment_owner_history
  ON career_assignments (owner_session_id, updated_at DESC);
CREATE INDEX idx_career_assignment_employment
  ON career_assignments (owner_session_id, employment_id, updated_at DESC);
