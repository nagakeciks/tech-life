CREATE TABLE player_game_calendars (
  owner_session_id TEXT PRIMARY KEY,
  day_index INTEGER NOT NULL CHECK (day_index >= 0),
  version INTEGER NOT NULL CHECK (version >= 1),
  initialized_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE employment_salary_snapshots (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  employment_id TEXT NOT NULL REFERENCES employment_records(id),
  vacancy_id TEXT NOT NULL,
  track_id TEXT NOT NULL CHECK (track_id IN ('dotnet-developer', 'it-support')),
  monthly_salary_sen INTEGER NOT NULL CHECK (monthly_salary_sen >= 0),
  start_day_index INTEGER NOT NULL CHECK (start_day_index >= 0),
  end_day_index INTEGER,
  policy_version TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_session_id, employment_id)
);

CREATE UNIQUE INDEX idx_salary_one_active ON employment_salary_snapshots (owner_session_id) WHERE end_day_index IS NULL;

CREATE TABLE daily_work_records (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  day_index INTEGER NOT NULL,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  day INTEGER NOT NULL,
  classification TEXT NOT NULL CHECK (classification IN ('completed_assignment', 'continued_assignment', 'no_assignment_available', 'skipped_workday', 'weekend', 'unemployed')),
  employment_id TEXT,
  source_scenario_session_id TEXT,
  paid_eligible INTEGER NOT NULL CHECK (paid_eligible IN (0, 1)),
  accrued_salary_sen INTEGER NOT NULL CHECK (accrued_salary_sen >= 0),
  career_xp INTEGER NOT NULL CHECK (career_xp >= 0),
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (owner_session_id, day_index),
  UNIQUE (owner_session_id, source_scenario_session_id)
);

CREATE TABLE payroll_records (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  employment_id TEXT NOT NULL REFERENCES employment_records(id),
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  accrued_salary_sen INTEGER NOT NULL CHECK (accrued_salary_sen >= 0),
  paid_salary_sen INTEGER NOT NULL CHECK (paid_salary_sen >= 0),
  transaction_id TEXT,
  policy_version TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (owner_session_id, employment_id, year, month)
);

CREATE TABLE financial_transactions (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('salary', 'expense', 'debt_repayment')),
  category TEXT NOT NULL,
  amount_sen INTEGER NOT NULL,
  balance_after_sen INTEGER NOT NULL CHECK (balance_after_sen >= 0),
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  day INTEGER NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  description TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (owner_session_id, source_type, source_id)
);

CREATE INDEX idx_financial_transactions_owner ON financial_transactions (owner_session_id, created_at DESC);

CREATE TABLE expense_obligations (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('rent', 'food', 'transportation', 'utilities')),
  original_amount_sen INTEGER NOT NULL CHECK (original_amount_sen >= 0),
  paid_amount_sen INTEGER NOT NULL CHECK (paid_amount_sen >= 0),
  remaining_amount_sen INTEGER NOT NULL CHECK (remaining_amount_sen >= 0),
  policy_version TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_session_id, year, month, category)
);

CREATE INDEX idx_expense_obligations_outstanding ON expense_obligations (owner_session_id, remaining_amount_sen, year, month);

CREATE TABLE calendar_advancements (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  from_version INTEGER NOT NULL,
  from_day_index INTEGER NOT NULL,
  to_day_index INTEGER NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (owner_session_id, request_id),
  UNIQUE (owner_session_id, from_day_index)
);

CREATE TRIGGER validate_calendar_advance BEFORE INSERT ON calendar_advancements
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM player_game_calendars
    WHERE owner_session_id = NEW.owner_session_id
      AND day_index = NEW.from_day_index
      AND version = NEW.from_version
  ) THEN RAISE(ABORT, 'stale calendar version') END;
END;

CREATE INDEX idx_calendar_advancements_owner ON calendar_advancements (owner_session_id, created_at DESC);
