CREATE TABLE career_level_definitions (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL CHECK (track_id IN ('dotnet-developer', 'it-support')),
  rank INTEGER NOT NULL CHECK (rank >= 1),
  title TEXT NOT NULL,
  salary_multiplier_bps INTEGER NOT NULL CHECK (salary_multiplier_bps >= 10000),
  promotion_enabled INTEGER NOT NULL CHECK (promotion_enabled IN (0, 1)),
  policy_version TEXT NOT NULL,
  UNIQUE (track_id, rank)
);

INSERT INTO career_level_definitions
  (id, track_id, rank, title, salary_multiplier_bps, promotion_enabled, policy_version)
VALUES
  ('dotnet-junior', 'dotnet-developer', 1, 'Junior .NET Developer', 10000, 1, 'career-promotions-v1'),
  ('dotnet-mid', 'dotnet-developer', 2, 'Mid-Level .NET Developer', 12500, 1, 'career-promotions-v1'),
  ('dotnet-senior', 'dotnet-developer', 3, 'Senior .NET Developer', 15500, 1, 'career-promotions-v1'),
  ('it-support-junior', 'it-support', 1, 'Junior IT Support', 10000, 0, 'career-promotions-v1'),
  ('it-support-engineer', 'it-support', 2, 'IT Support Engineer', 12500, 0, 'career-promotions-v1'),
  ('it-support-senior', 'it-support', 3, 'Senior IT Support Engineer', 15500, 0, 'career-promotions-v1');

CREATE TABLE employment_career_states (
  employment_id TEXT PRIMARY KEY REFERENCES employment_records(id),
  owner_session_id TEXT NOT NULL,
  track_id TEXT NOT NULL CHECK (track_id IN ('dotnet-developer', 'it-support')),
  level_id TEXT NOT NULL REFERENCES career_level_definitions(id),
  initial_position_title TEXT NOT NULL,
  current_position_title TEXT NOT NULL,
  initial_salary_sen INTEGER NOT NULL CHECK (initial_salary_sen >= 0),
  version INTEGER NOT NULL CHECK (version >= 1),
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_session_id, employment_id)
);

CREATE TABLE promotion_reviews (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  employment_id TEXT NOT NULL REFERENCES employment_records(id),
  from_level_id TEXT NOT NULL REFERENCES career_level_definitions(id),
  to_level_id TEXT NOT NULL REFERENCES career_level_definitions(id),
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined')),
  cycle INTEGER NOT NULL CHECK (cycle >= 1),
  version INTEGER NOT NULL CHECK (version >= 1),
  created_day_index INTEGER NOT NULL CHECK (created_day_index >= 0),
  decided_day_index INTEGER,
  next_review_day_index INTEGER,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  decided_at TEXT,
  UNIQUE (owner_session_id, employment_id, from_level_id, to_level_id, cycle)
);

CREATE UNIQUE INDEX idx_promotion_one_pending_employment
  ON promotion_reviews (owner_session_id, employment_id) WHERE status = 'pending';
CREATE INDEX idx_promotion_reviews_owner
  ON promotion_reviews (owner_session_id, employment_id, created_day_index DESC);

CREATE TABLE promotion_decisions (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  promotion_id TEXT NOT NULL UNIQUE REFERENCES promotion_reviews(id),
  employment_id TEXT NOT NULL REFERENCES employment_records(id),
  decision TEXT NOT NULL CHECK (decision IN ('accepted', 'declined')),
  request_id TEXT NOT NULL,
  expected_version INTEGER NOT NULL CHECK (expected_version >= 1),
  decided_day_index INTEGER NOT NULL CHECK (decided_day_index >= 0),
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (owner_session_id, request_id)
);

CREATE TRIGGER validate_promotion_decision BEFORE INSERT ON promotion_decisions
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM promotion_reviews
    WHERE id = NEW.promotion_id
      AND owner_session_id = NEW.owner_session_id
      AND employment_id = NEW.employment_id
      AND status = 'pending'
      AND version = NEW.expected_version
  ) THEN RAISE(ABORT, 'stale promotion review') END;
END;

CREATE TABLE employment_role_history (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  employment_id TEXT NOT NULL REFERENCES employment_records(id),
  promotion_id TEXT NOT NULL UNIQUE REFERENCES promotion_reviews(id),
  previous_level_id TEXT NOT NULL REFERENCES career_level_definitions(id),
  new_level_id TEXT NOT NULL REFERENCES career_level_definitions(id),
  accepted_day_index INTEGER NOT NULL CHECK (accepted_day_index >= 0),
  effective_day_index INTEGER NOT NULL CHECK (effective_day_index >= 0),
  payload TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_role_history_owner
  ON employment_role_history (owner_session_id, employment_id, accepted_day_index DESC);

CREATE TABLE salary_change_schedules (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  employment_id TEXT NOT NULL REFERENCES employment_records(id),
  promotion_id TEXT NOT NULL UNIQUE REFERENCES promotion_reviews(id),
  previous_salary_sen INTEGER NOT NULL CHECK (previous_salary_sen >= 0),
  new_salary_sen INTEGER NOT NULL CHECK (new_salary_sen >= 0),
  accepted_day_index INTEGER NOT NULL CHECK (accepted_day_index >= 0),
  effective_day_index INTEGER NOT NULL CHECK (effective_day_index >= 0),
  payload TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (owner_session_id, employment_id, effective_day_index)
);

CREATE INDEX idx_salary_change_owner_effective
  ON salary_change_schedules (owner_session_id, employment_id, effective_day_index);
