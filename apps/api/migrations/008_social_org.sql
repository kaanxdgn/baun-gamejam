-- Medya, belgeler, sponsor, bütçe, organizasyon
CREATE TYPE media_status AS ENUM ('visible', 'hidden', 'removed');
CREATE TYPE certificate_kind AS ENUM ('participant', 'instructor', 'assistant_instructor', 'jury', 'award');

CREATE TABLE albums (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  name text NOT NULL,
  UNIQUE (event_id, name)
);
CREATE TABLE media_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events,
  album_id uuid REFERENCES albums ON DELETE SET NULL,
  author_id uuid NOT NULL REFERENCES users,
  file_id uuid NOT NULL REFERENCES files,
  thumbnail_file_id uuid REFERENCES files,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  caption text NOT NULL DEFAULT '',
  is_public boolean NOT NULL DEFAULT false,
  status media_status NOT NULL DEFAULT 'visible',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_posts_idx ON media_posts (event_id, created_at DESC) WHERE status = 'visible';
CREATE TABLE media_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES media_posts ON DELETE CASCADE,
  user_id uuid REFERENCES users,
  team_id uuid REFERENCES teams,
  CHECK (num_nonnulls(user_id, team_id) = 1),
  UNIQUE NULLS NOT DISTINCT (post_id, user_id, team_id)
);
CREATE TABLE media_likes (
  post_id uuid NOT NULL REFERENCES media_posts ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE TABLE media_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES media_posts ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  status media_status NOT NULL DEFAULT 'visible',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_comments_idx ON media_comments (post_id, created_at);
CREATE TABLE media_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES media_posts ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES users,
  reason text NOT NULL,
  resolved_at timestamptz,
  resolved_by uuid REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, reporter_id)
);

CREATE TABLE certificate_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  kind certificate_kind NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  conditions jsonb NOT NULL DEFAULT '{}',
  design jsonb NOT NULL DEFAULT '{}',
  UNIQUE (event_id, kind)
);
CREATE TABLE certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events,
  user_id uuid NOT NULL REFERENCES users,
  kind certificate_kind NOT NULL,
  award_id uuid REFERENCES awards,
  serial_no text NOT NULL UNIQUE,
  holder_name text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users,
  revoke_reason text,
  CHECK (revoked_at IS NULL OR revoke_reason IS NOT NULL)
);
CREATE UNIQUE INDEX certificates_active_idx ON certificates (event_id, user_id, kind, award_id) NULLS NOT DISTINCT WHERE revoked_at IS NULL;

CREATE TABLE sponsors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  name text NOT NULL,
  logo_file_id uuid REFERENCES files,
  website text,
  tier text NOT NULL DEFAULT '',
  cash_kurus bigint NOT NULL DEFAULT 0 CHECK (cash_kurus >= 0),
  in_kind text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE (event_id, name)
);
CREATE TABLE budget_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  name text NOT NULL,
  planned_kurus bigint NOT NULL DEFAULT 0 CHECK (planned_kurus >= 0),
  UNIQUE (event_id, name),
  UNIQUE (id, event_id)
);
CREATE TABLE budget_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events,
  category_id uuid,
  direction text NOT NULL CHECK (direction IN ('income', 'expense')),
  amount_kurus bigint NOT NULL CHECK (amount_kurus > 0),
  description text NOT NULL,
  occurred_on date NOT NULL,
  sponsor_id uuid REFERENCES sponsors,
  created_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (category_id, event_id) REFERENCES budget_categories (id, event_id)
);
CREATE INDEX budget_entries_idx ON budget_entries (event_id, occurred_on);

CREATE TABLE workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  name text NOT NULL,
  capacity integer CHECK (capacity > 0),
  team_id uuid UNIQUE REFERENCES teams,
  UNIQUE (event_id, name)
);
CREATE TABLE equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  name text NOT NULL,
  serial_no text,
  notes text NOT NULL DEFAULT '',
  UNIQUE (event_id, serial_no)
);
CREATE TABLE equipment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id uuid NOT NULL REFERENCES equipment ON DELETE CASCADE,
  team_id uuid REFERENCES teams,
  workspace_id uuid REFERENCES workspaces,
  allocated_at timestamptz NOT NULL DEFAULT now(),
  returned_at timestamptz,
  CHECK (num_nonnulls(team_id, workspace_id) = 1)
);
CREATE UNIQUE INDEX equipment_active_idx ON equipment_allocations (equipment_id) WHERE returned_at IS NULL;
CREATE TABLE catering_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  served_at timestamptz NOT NULL,
  title text NOT NULL,
  headcount integer NOT NULL CHECK (headcount > 0),
  notes text NOT NULL DEFAULT ''
);
CREATE INDEX catering_plans_idx ON catering_plans (event_id, served_at);
CREATE TABLE organizer_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  assignee_id uuid REFERENCES users,
  due_at timestamptz,
  status task_status NOT NULL DEFAULT 'todo',
  created_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX organizer_tasks_idx ON organizer_tasks (event_id, status);
