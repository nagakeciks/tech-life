CREATE TABLE interview_invitations (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  track_id TEXT NOT NULL,
  configuration_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('offered', 'accepted', 'in_progress', 'completed', 'expired')),
  version INTEGER NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX idx_interview_invitations_owner
  ON interview_invitations (owner_session_id, updated_at DESC);

CREATE TABLE interview_attempts (
  id TEXT PRIMARY KEY,
  invitation_id TEXT NOT NULL UNIQUE REFERENCES interview_invitations(id),
  owner_session_id TEXT NOT NULL,
  track_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'expired')),
  version INTEGER NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX idx_interview_attempts_owner
  ON interview_attempts (owner_session_id, updated_at DESC);

CREATE UNIQUE INDEX idx_interview_attempts_one_active_owner
  ON interview_attempts (owner_session_id)
  WHERE status = 'active';
