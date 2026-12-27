-- Dosyalar, etkinlikler, temalar, etkinlik rolleri
CREATE TYPE file_visibility AS ENUM ('public', 'event', 'team', 'private');
CREATE TYPE event_status AS ENUM ('draft', 'published', 'archived');

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 3 AND 160),
  year smallint NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  tagline text,
  description text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  contact_email citext,
  contact_phone text,
  rules text NOT NULL DEFAULT '',
  status event_status NOT NULL DEFAULT 'draft',
  application_starts_at timestamptz,
  application_ends_at timestamptz,
  confirmation_deadline timestamptz,
  training_starts_at timestamptz,
  training_ends_at timestamptz,
  jam_starts_at timestamptz,
  jam_ends_at timestamptz,
  results_at timestamptz,
  programmer_quota integer NOT NULL DEFAULT 0 CHECK (programmer_quota >= 0),
  designer_quota integer NOT NULL DEFAULT 0 CHECK (designer_quota >= 0),
  settings jsonb NOT NULL DEFAULT '{}',
  copied_from uuid REFERENCES events,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users,
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (application_ends_at > application_starts_at),
  CHECK (training_ends_at > training_starts_at),
  CHECK (jam_ends_at > jam_starts_at),
  CHECK (results_at >= jam_ends_at)
);
CREATE INDEX events_status_year_idx ON events (status, year DESC);
CREATE TRIGGER events_updated BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION set_updated_at();
ALTER TABLE audit_logs ADD FOREIGN KEY (event_id) REFERENCES events;

-- Aynı kişi aynı kapsamda bir rolü bir kez alır; sistem yöneticiliği etkinlikten bağımsızdır.
CREATE TABLE role_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  role role_name NOT NULL,
  event_id uuid REFERENCES events,
  granted_by uuid REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (user_id, role, event_id),
  CHECK ((role = 'system_admin') = (event_id IS NULL))
);
CREATE INDEX role_assignments_event_idx ON role_assignments (event_id, role);

CREATE TABLE files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid REFERENCES users,
  event_id uuid REFERENCES events,
  visibility file_visibility NOT NULL DEFAULT 'private',
  purpose text NOT NULL,
  original_name text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  sha256 bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX files_owner_idx ON files (owner_id) WHERE deleted_at IS NULL;
CREATE INDEX files_event_idx ON files (event_id, purpose) WHERE deleted_at IS NULL;
ALTER TABLE users ADD FOREIGN KEY (avatar_file_id) REFERENCES files;

-- Tema her etkinliğin kendi satırıdır; yeni etkinliğin teması eskisini değiştiremez.
CREATE TABLE event_themes (
  event_id uuid PRIMARY KEY REFERENCES events ON DELETE CASCADE,
  logo_file_id uuid REFERENCES files,
  cover_file_id uuid REFERENCES files,
  background_file_id uuid REFERENCES files,
  color_primary text NOT NULL DEFAULT '#1f4fd8' CHECK (color_primary ~ '^#[0-9a-fA-F]{6}$'),
  color_accent text NOT NULL DEFAULT '#ffb000' CHECK (color_accent ~ '^#[0-9a-fA-F]{6}$'),
  color_surface text NOT NULL DEFAULT '#ffffff' CHECK (color_surface ~ '^#[0-9a-fA-F]{6}$'),
  color_text text NOT NULL DEFAULT '#101828' CHECK (color_text ~ '^#[0-9a-fA-F]{6}$'),
  font_heading text NOT NULL DEFAULT 'bricolage',
  font_body text NOT NULL DEFAULT 'instrument',
  layout jsonb NOT NULL DEFAULT '["countdown","about","schedule","rules","instructors","organizers","sponsors","faq"]',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER event_themes_updated BEFORE UPDATE ON event_themes FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE event_faqs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  question text NOT NULL,
  answer text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0
);
CREATE INDEX event_faqs_event_idx ON event_faqs (event_id, sort_order);

-- Arşivlenen etkinliğin kendisi ve teması donar. Arşivden çıkarma tek izinli değişikliktir.
CREATE FUNCTION protect_archived_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'archived' AND (TG_OP = 'DELETE' OR NEW.status = 'archived') THEN
    RAISE EXCEPTION 'arsivlenmis etkinlik degistirilemez' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER events_archive_guard BEFORE UPDATE OR DELETE ON events FOR EACH ROW EXECUTE FUNCTION protect_archived_event();

CREATE FUNCTION protect_archived_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.event_id ELSE NEW.event_id END;
BEGIN
  IF EXISTS (SELECT 1 FROM events WHERE id = target AND status = 'archived') THEN
    RAISE EXCEPTION 'arsivlenmis etkinlik degistirilemez' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER themes_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON event_themes FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER faqs_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON event_faqs FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
