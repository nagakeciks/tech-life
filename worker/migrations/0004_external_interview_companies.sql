ALTER TABLE interview_invitations
  ADD COLUMN company_id TEXT NOT NULL DEFAULT 'nexa-technologies';

ALTER TABLE interview_attempts
  ADD COLUMN company_id TEXT NOT NULL DEFAULT 'nexa-technologies';

CREATE INDEX idx_interview_invitations_company
  ON interview_invitations (company_id, updated_at DESC);

CREATE INDEX idx_interview_attempts_company
  ON interview_attempts (company_id, updated_at DESC);
