-- E-posta kuyruğu, şablonlar, duyurular, bildirimler
CREATE TYPE email_status AS ENUM ('queued', 'sending', 'sent', 'failed');

CREATE TABLE email_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid REFERENCES events ON DELETE CASCADE,
  key text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  updated_by uuid REFERENCES users,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (event_id, key)
);

-- İş kaydıyla aynı transaction içinde yazılır, ayrı bir işçi gönderir.
-- Kuyrukta şifre veya bağlantı anahtarı tutulmaz; anahtar gönderim anında üretilir.
CREATE TABLE email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid REFERENCES events,
  user_id uuid REFERENCES users ON DELETE SET NULL,
  to_email citext NOT NULL,
  template_key text NOT NULL,
  params jsonb NOT NULL DEFAULT '{}',
  dedupe_key text UNIQUE,
  status email_status NOT NULL DEFAULT 'queued',
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_outbox_due_idx ON email_outbox (next_attempt_at) WHERE status IN ('queued', 'sending');
CREATE INDEX email_outbox_event_idx ON email_outbox (event_id, created_at DESC);

CREATE TABLE announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  audience role_name[] NOT NULL DEFAULT '{}',
  is_public boolean NOT NULL DEFAULT false,
  publish_at timestamptz NOT NULL DEFAULT now(),
  dispatched_at timestamptz,
  created_by uuid REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX announcements_event_idx ON announcements (event_id, publish_at DESC);
CREATE INDEX announcements_due_idx ON announcements (publish_at) WHERE dispatched_at IS NULL;

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  event_id uuid REFERENCES events,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  link text,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
