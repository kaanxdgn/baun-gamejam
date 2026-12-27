-- Eğitim, hakediş, yoklama
CREATE TYPE staff_role AS ENUM ('instructor', 'assistant_instructor');
CREATE TYPE earning_status AS ENUM ('draft', 'pending_payment', 'approved', 'paid');
CREATE TYPE attendance_status AS ENUM ('present', 'late', 'excused', 'absent');

CREATE TABLE trainings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  cancelled_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  UNIQUE (id, event_id)
);
CREATE INDEX trainings_event_idx ON trainings (event_id, starts_at);

CREATE TABLE training_staff (
  training_id uuid NOT NULL REFERENCES trainings ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users,
  role staff_role NOT NULL,
  PRIMARY KEY (training_id, user_id)
);
CREATE INDEX training_staff_user_idx ON training_staff (user_id);

CREATE TABLE training_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  training_id uuid NOT NULL REFERENCES trainings ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('note', 'slides', 'pdf', 'source', 'video', 'link')),
  title text NOT NULL,
  body text,
  url text,
  file_id uuid REFERENCES files,
  created_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(body, url, file_id) >= 1)
);
CREATE INDEX training_materials_idx ON training_materials (training_id);

CREATE TABLE training_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  training_id uuid NOT NULL REFERENCES trainings ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX training_questions_idx ON training_questions (training_id, created_at);
CREATE TABLE training_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES training_questions ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX training_answers_idx ON training_answers (question_id);
CREATE TABLE training_ratings (
  training_id uuid NOT NULL REFERENCES trainings ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (training_id, user_id)
);

-- Para tutarları kuruş cinsinden tam sayıdır; kayan nokta hatası oluşmaz.
CREATE TABLE fee_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events,
  user_id uuid NOT NULL REFERENCES users,
  training_id uuid,
  role staff_role NOT NULL,
  hourly_rate_kurus bigint NOT NULL CHECK (hourly_rate_kurus >= 0),
  updated_by uuid REFERENCES users,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (training_id, event_id) REFERENCES trainings (id, event_id) ON DELETE CASCADE,
  UNIQUE NULLS NOT DISTINCT (event_id, user_id, role, training_id)
);

CREATE TABLE earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  training_id uuid NOT NULL REFERENCES trainings,
  user_id uuid NOT NULL REFERENCES users,
  role staff_role NOT NULL,
  planned_minutes integer NOT NULL CHECK (planned_minutes > 0),
  actual_minutes integer CHECK (actual_minutes >= 0),
  approved_minutes integer CHECK (approved_minutes >= 0),
  rate_kurus_snapshot bigint CHECK (rate_kurus_snapshot >= 0),
  amount_kurus bigint CHECK (amount_kurus >= 0),
  status earning_status NOT NULL DEFAULT 'draft',
  approved_by uuid REFERENCES users,
  approved_at timestamptz,
  paid_at timestamptz,
  payment_note text,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (training_id, user_id),
  CHECK (status = 'draft' OR num_nonnulls(approved_minutes, rate_kurus_snapshot, amount_kurus) = 3),
  CHECK (status <> 'paid' OR paid_at IS NOT NULL)
);
CREATE INDEX earnings_user_idx ON earnings (user_id, status);

CREATE TABLE earning_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  earning_id uuid NOT NULL REFERENCES earnings,
  old_values jsonb NOT NULL,
  new_values jsonb NOT NULL,
  reason text NOT NULL CHECK (length(trim(reason)) >= 5),
  adjusted_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER earning_adjustments_immutable BEFORE UPDATE OR DELETE ON earning_adjustments FOR EACH ROW EXECUTE FUNCTION forbid_change();

CREATE TABLE attendance_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  training_id uuid NOT NULL REFERENCES trainings,
  label text NOT NULL,
  starts_at timestamptz NOT NULL,
  late_after timestamptz NOT NULL,
  closes_at timestamptz NOT NULL,
  created_by uuid REFERENCES users,
  UNIQUE (training_id, label),
  CHECK (starts_at <= late_after AND late_after <= closes_at)
);
CREATE TABLE attendance_qr_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES attendance_sessions ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES attendance_sessions,
  user_id uuid NOT NULL REFERENCES users,
  status attendance_status NOT NULL,
  source text NOT NULL CHECK (source IN ('manual', 'qr', 'system')),
  note text,
  recorded_by uuid REFERENCES users,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, user_id)
);
CREATE INDEX attendance_records_user_idx ON attendance_records (user_id);
CREATE TABLE attendance_changes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  record_id uuid NOT NULL REFERENCES attendance_records,
  old_status attendance_status NOT NULL,
  new_status attendance_status NOT NULL,
  reason text NOT NULL,
  changed_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER attendance_changes_immutable BEFORE UPDATE OR DELETE ON attendance_changes FOR EACH ROW EXECUTE FUNCTION forbid_change();
