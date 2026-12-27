-- Yaratıcı girdiler, takımlar, Game Jam, oyun teslimi
CREATE TYPE task_status AS ENUM ('todo', 'doing', 'done');
CREATE TYPE support_status AS ENUM ('open', 'in_progress', 'resolved');

CREATE TABLE creative_inputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events,
  user_id uuid NOT NULL REFERENCES users,
  kind text NOT NULL CHECK (kind IN ('concept', 'color', 'sentence')),
  position smallint NOT NULL CHECK (position >= 1),
  value text NOT NULL CHECK (length(value) BETWEEN 1 AND 300),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'color' OR value ~ '^#[0-9a-fA-F]{6}$'),
  UNIQUE (event_id, user_id, kind, position)
);

CREATE TABLE team_generations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events,
  seed text NOT NULL,
  rules jsonb NOT NULL,
  proposal jsonb NOT NULL,
  applied_at timestamptz,
  created_by uuid REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX team_generations_idx ON team_generations (event_id, created_at DESC);

CREATE TABLE teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events,
  name text NOT NULL,
  profile text NOT NULL DEFAULT '',
  logo_file_id uuid REFERENCES files,
  repo_url text,
  generation_id uuid REFERENCES team_generations,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, name),
  UNIQUE (id, event_id)
);

-- event_id burada tekrar tutulur: bir kişinin bir etkinlikte tek aktif takımı olması böylece indeksle sağlanır.
CREATE TABLE team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL,
  event_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users,
  category participant_category NOT NULL,
  duty text,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  change_reason text,
  FOREIGN KEY (team_id, event_id) REFERENCES teams (id, event_id)
);
CREATE UNIQUE INDEX team_members_active_idx ON team_members (event_id, user_id) WHERE left_at IS NULL;
CREATE INDEX team_members_team_idx ON team_members (team_id) WHERE left_at IS NULL;

-- Tema metni etkinlik tablosundan ayrıdır; genel etkinlik sorguları onu yanlışlıkla döndüremez.
CREATE TABLE jam_themes (
  event_id uuid PRIMARY KEY REFERENCES events,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  reveal_at timestamptz NOT NULL
);

CREATE TABLE deadline_extensions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events,
  team_id uuid REFERENCES teams,
  new_deadline timestamptz NOT NULL,
  reason text NOT NULL,
  created_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX deadline_extensions_idx ON deadline_extensions (event_id, team_id);

CREATE TABLE team_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES teams ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  assignee_id uuid REFERENCES users,
  status task_status NOT NULL DEFAULT 'todo',
  created_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX team_tasks_idx ON team_tasks (team_id, status);
CREATE TABLE devlogs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES teams ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users,
  title text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX devlogs_idx ON devlogs (team_id, created_at DESC);
CREATE TABLE support_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES teams ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES users,
  assigned_to uuid REFERENCES users,
  subject text NOT NULL,
  body text NOT NULL,
  status support_status NOT NULL DEFAULT 'open',
  resolution text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_requests_idx ON support_requests (team_id, status);

CREATE TABLE games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL,
  team_id uuid NOT NULL UNIQUE,
  slug text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  genre text,
  engine text,
  technologies text[] NOT NULL DEFAULT '{}',
  instructions text NOT NULL DEFAULT '',
  video_url text,
  cover_file_id uuid REFERENCES files,
  published_at timestamptz,
  published_by uuid REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (team_id, event_id) REFERENCES teams (id, event_id),
  UNIQUE (event_id, slug),
  UNIQUE (id, event_id)
);
CREATE TABLE game_screenshots (
  game_id uuid NOT NULL REFERENCES games ON DELETE CASCADE,
  file_id uuid NOT NULL REFERENCES files,
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (game_id, file_id)
);
CREATE TABLE game_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES games,
  version_no integer NOT NULL CHECK (version_no >= 1),
  notes text NOT NULL DEFAULT '',
  source_url text,
  download_url text,
  build_file_id uuid REFERENCES files,
  is_html5 boolean NOT NULL DEFAULT false,
  is_final boolean NOT NULL DEFAULT false,
  submitted_by uuid NOT NULL REFERENCES users,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_id, version_no),
  CHECK (num_nonnulls(source_url, download_url, build_file_id) >= 1)
);
CREATE UNIQUE INDEX game_submissions_final_idx ON game_submissions (game_id) WHERE is_final;
