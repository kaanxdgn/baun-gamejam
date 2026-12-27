-- Başvuru, değerlendirme, seçim, davet
CREATE TYPE participant_category AS ENUM ('programmer', 'designer');
CREATE TYPE application_status AS ENUM ('submitted', 'accepted', 'waitlisted', 'rejected', 'withdrawn');
CREATE TYPE invitation_status AS ENUM ('pending', 'confirmed', 'declined', 'expired');
CREATE TYPE criterion_scope AS ENUM ('application', 'jury');

CREATE TABLE faculties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true
);
CREATE TABLE departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  faculty_id uuid NOT NULL REFERENCES faculties,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (faculty_id, name),
  UNIQUE (id, faculty_id)
);

CREATE TABLE application_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  key text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]*$'),
  label text NOT NULL,
  field_type text NOT NULL CHECK (field_type IN ('text', 'textarea', 'url', 'number', 'select', 'multiselect', 'checkbox')),
  options jsonb NOT NULL DEFAULT '[]',
  is_required boolean NOT NULL DEFAULT false,
  is_enabled boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE (event_id, key)
);

CREATE TABLE applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events,
  user_id uuid NOT NULL REFERENCES users,
  full_name text NOT NULL,
  student_no text NOT NULL CHECK (student_no ~ '^[0-9]{6,15}$'),
  phone text NOT NULL,
  email citext NOT NULL,
  faculty_id uuid NOT NULL,
  department_id uuid NOT NULL,
  class_year smallint NOT NULL CHECK (class_year BETWEEN 0 AND 6),
  gpa numeric(3,2) NOT NULL CHECK (gpa BETWEEN 0 AND 4),
  category participant_category NOT NULL,
  transcript_file_id uuid NOT NULL REFERENCES files,
  github_url text,
  portfolio_url text,
  experience text,
  tools text,
  motivation text,
  extra jsonb NOT NULL DEFAULT '{}',
  status application_status NOT NULL DEFAULT 'submitted',
  previously_rejected boolean NOT NULL DEFAULT false,
  student_verified_at timestamptz,
  student_verified_by uuid REFERENCES users,
  waitlist_rank integer,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id),
  UNIQUE (event_id, student_no),
  UNIQUE (event_id, email),
  UNIQUE (id, event_id),
  FOREIGN KEY (department_id, faculty_id) REFERENCES departments (id, faculty_id)
);
CREATE INDEX applications_list_idx ON applications (event_id, status, category, created_at);
CREATE INDEX applications_student_idx ON applications (student_no, status);
CREATE TRIGGER applications_updated BEFORE UPDATE ON applications FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE evaluation_criteria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  scope criterion_scope NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  min_score numeric(6,2) NOT NULL DEFAULT 0,
  max_score numeric(6,2) NOT NULL DEFAULT 10,
  weight numeric(5,2) NOT NULL CHECK (weight > 0 AND weight <= 100),
  sort_order integer NOT NULL DEFAULT 0,
  CHECK (max_score > min_score),
  UNIQUE (event_id, scope, name),
  UNIQUE (id, event_id)
);

CREATE TABLE application_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications ON DELETE CASCADE,
  reviewer_id uuid NOT NULL REFERENCES users,
  private_note text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (application_id, reviewer_id)
);
CREATE TABLE application_scores (
  review_id uuid NOT NULL REFERENCES application_reviews ON DELETE CASCADE,
  criterion_id uuid NOT NULL REFERENCES evaluation_criteria,
  score numeric(6,2) NOT NULL,
  PRIMARY KEY (review_id, criterion_id)
);

CREATE TABLE selection_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications ON DELETE CASCADE,
  from_status application_status NOT NULL,
  to_status application_status NOT NULL,
  is_manual boolean NOT NULL,
  reason text,
  decided_by uuid REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_manual OR length(trim(reason)) >= 5)
);
CREATE INDEX selection_decisions_app_idx ON selection_decisions (application_id, created_at);

CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications ON DELETE CASCADE,
  status invitation_status NOT NULL DEFAULT 'pending',
  respond_by timestamptz NOT NULL,
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX invitations_active_idx ON invitations (application_id) WHERE status IN ('pending', 'confirmed');
CREATE INDEX invitations_due_idx ON invitations (respond_by) WHERE status = 'pending';
