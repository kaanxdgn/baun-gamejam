-- Duyuru, medya, sertifika, bütçe kuralları ve veritabanı güvenceleri
DO $$
DECLARE extra jsonb := '{"media":{"uploads":true,"publicPosts":"members"},"reminders":{"application":24,"confirmation":12,"training":24,"submission":6,"jury":24}}';
  base jsonb := '{"visibility":{"people":true,"quota":true,"schedule":true},"selection":{"classYearBonus":{"2":5,"3":5},"previousRejectionBonus":5,"waitlist":{"programmer":8,"designer":4},"autoInviteWaitlist":true,"responseHours":48},"attendance":{"minPercent":70,"latePercent":50,"excused":"exclude","qrSeconds":45},"creative":{"deadline":null,"inputs":[{"key":"kavram","label":"Kavram","type":"word","count":2},{"key":"renk","label":"Renk","type":"color","count":2},{"key":"cumle","label":"Cümle","type":"sentence","count":1}]},"teams":{"count":8,"programmers":2,"designers":1},"jury":{"tieBreak":"criteria"},"voting":{"enabled":false,"startsAt":null,"endsAt":null,"audience":"all"}}';
BEGIN
  EXECUTE format('ALTER TABLE events ALTER COLUMN settings SET DEFAULT %L::jsonb', base || extra);
  ALTER TABLE events DISABLE TRIGGER events_archive_guard;
  UPDATE events SET settings = extra || settings;
  ALTER TABLE events ENABLE TRIGGER events_archive_guard;
END $$;

ALTER TABLE announcements ADD COLUMN send_email boolean NOT NULL DEFAULT false;
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;

ALTER TABLE media_posts ADD COLUMN width integer, ADD COLUMN height integer, ADD COLUMN moderation_reason text;
CREATE INDEX media_reports_open_idx ON media_reports (post_id) WHERE resolved_at IS NULL;
CREATE INDEX media_tags_user_idx ON media_tags (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX media_tags_team_idx ON media_tags (team_id) WHERE team_id IS NOT NULL;

-- Otomatik tanımlama etkinlik başına şablonda bir kez yapılır; arşivli etkinliğin kendi satırına dokunulmaz.
ALTER TABLE certificate_templates ADD COLUMN auto_issued_at timestamptz;
CREATE INDEX certificates_user_idx ON certificates (user_id);
-- Düzenlenmiş belgenin içeriği değişmez; yalnızca bir kez iptal edilebilir. Yanlışlık varsa iptal edilip yenisi düzenlenir.
CREATE FUNCTION protect_certificate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.revoked_at IS NOT NULL OR (NEW.event_id, NEW.user_id, NEW.kind, NEW.award_id, NEW.serial_no, NEW.holder_name, NEW.title, NEW.body, NEW.issued_at) IS DISTINCT FROM (OLD.event_id, OLD.user_id, OLD.kind, OLD.award_id, OLD.serial_no, OLD.holder_name, OLD.title, OLD.body, OLD.issued_at) THEN
    RAISE EXCEPTION 'duzenlenmis belge degistirilemez' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER certificates_guard BEFORE UPDATE OR DELETE ON certificates FOR EACH ROW EXECUTE FUNCTION protect_certificate();

-- Bir gelir kaydının sponsoru aynı etkinliğe ait olmalıdır.
ALTER TABLE sponsors ADD UNIQUE (id, event_id);
ALTER TABLE budget_entries DROP CONSTRAINT budget_entries_sponsor_id_fkey, ADD FOREIGN KEY (sponsor_id, event_id) REFERENCES sponsors (id, event_id);
ALTER TABLE budget_entries ADD CHECK (sponsor_id IS NULL OR direction = 'income');

CREATE TRIGGER sponsors_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON sponsors FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER budget_categories_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON budget_categories FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER budget_entries_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON budget_entries FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER announcements_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON announcements FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
