-- Kişisel veri saklama/silme ve dosyaları isteğe bağlı olarak veritabanında tutma
ALTER TABLE applications ADD COLUMN anonymized_at timestamptz;
ALTER TABLE users ADD COLUMN erased_at timestamptz;

-- Arşivlenen etkinliğin başvurusu değişmez; tek istisna kişisel alanların geri dönüşsüz silinmesidir.
CREATE FUNCTION protect_archived_application() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.event_id ELSE NEW.event_id END;
BEGIN
  IF EXISTS (SELECT 1 FROM events WHERE id = target AND status = 'archived') THEN
    IF TG_OP = 'UPDATE' AND OLD.anonymized_at IS NULL AND NEW.anonymized_at IS NOT NULL
       AND (NEW.event_id, NEW.user_id, NEW.status, NEW.category, NEW.faculty_id, NEW.department_id, NEW.class_year, NEW.previously_rejected, NEW.created_at)
         IS NOT DISTINCT FROM (OLD.event_id, OLD.user_id, OLD.status, OLD.category, OLD.faculty_id, OLD.department_id, OLD.class_year, OLD.previously_rejected, OLD.created_at) THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'arsivlenmis etkinlik degistirilemez' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER applications_archive_guard ON applications;
CREATE TRIGGER applications_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON applications FOR EACH ROW EXECUTE FUNCTION protect_archived_application();

-- STORAGE=database iken yüklenen dosyaların içeriği. Diski kalıcı olmayan barındırma için.
CREATE TABLE file_blobs (
  storage_key text PRIMARY KEY,
  data bytea NOT NULL
);
ALTER TABLE file_blobs ALTER COLUMN data SET STORAGE EXTERNAL;

CREATE INDEX sessions_expiry_idx ON sessions (expires_at);
