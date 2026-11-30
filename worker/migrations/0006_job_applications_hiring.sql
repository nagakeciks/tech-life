ALTER TABLE interview_invitations ADD COLUMN application_id TEXT;
ALTER TABLE interview_invitations ADD COLUMN vacancy_id TEXT;
ALTER TABLE interview_invitations ADD COLUMN source TEXT NOT NULL DEFAULT 'legacy';

ALTER TABLE interview_attempts ADD COLUMN application_id TEXT;
ALTER TABLE interview_attempts ADD COLUMN vacancy_id TEXT;
ALTER TABLE interview_attempts ADD COLUMN source TEXT NOT NULL DEFAULT 'legacy';

CREATE INDEX idx_interview_invitations_application ON interview_invitations (application_id);
CREATE UNIQUE INDEX idx_interview_invitations_one_application
  ON interview_invitations (application_id) WHERE application_id IS NOT NULL;
CREATE INDEX idx_interview_attempts_application ON interview_attempts (application_id);

CREATE TABLE job_applications (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  vacancy_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  track_id TEXT NOT NULL CHECK (track_id IN ('dotnet-developer', 'it-support')),
  status TEXT NOT NULL CHECK (status IN (
    'submitted', 'under_review', 'interview_invited', 'interview_accepted',
    'interview_in_progress', 'interview_completed', 'offer_issued', 'hired',
    'rejected', 'withdrawn', 'offer_declined'
  )),
  interview_invitation_id TEXT NOT NULL UNIQUE REFERENCES interview_invitations(id),
  version INTEGER NOT NULL,
  payload TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_session_id, vacancy_id)
);

CREATE INDEX idx_job_applications_owner ON job_applications (owner_session_id, updated_at DESC);
CREATE INDEX idx_job_applications_company ON job_applications (company_id, updated_at DESC);

CREATE TABLE hiring_decisions (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  application_id TEXT NOT NULL UNIQUE REFERENCES job_applications(id),
  vacancy_id TEXT NOT NULL,
  interview_attempt_id TEXT NOT NULL UNIQUE REFERENCES interview_attempts(id),
  outcome TEXT NOT NULL CHECK (outcome IN ('offer', 'rejected')),
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_hiring_decisions_owner ON hiring_decisions (owner_session_id, created_at DESC);

CREATE TABLE job_offers (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  application_id TEXT NOT NULL UNIQUE REFERENCES job_applications(id),
  vacancy_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('offered', 'accepted', 'declined')),
  version INTEGER NOT NULL,
  payload TEXT NOT NULL,
  issued_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_job_offers_owner ON job_offers (owner_session_id, updated_at DESC);

CREATE TABLE employment_records (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  application_id TEXT NOT NULL UNIQUE REFERENCES job_applications(id),
  vacancy_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  track_id TEXT NOT NULL CHECK (track_id IN ('dotnet-developer', 'it-support')),
  status TEXT NOT NULL CHECK (status IN ('active', 'ended')),
  payload TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT
);

CREATE INDEX idx_employment_records_owner ON employment_records (owner_session_id, started_at DESC);
CREATE UNIQUE INDEX idx_employment_one_active_owner
  ON employment_records (owner_session_id) WHERE status = 'active';

