-- Etkinlik ayarları, puan görünümü ve seçim kurallarının veritabanı güvenceleri
ALTER TYPE invitation_status ADD VALUE 'cancelled';

ALTER TABLE events ALTER COLUMN settings SET DEFAULT '{"visibility":{"people":true,"quota":true,"schedule":true},"selection":{"classYearBonus":{"2":5,"3":5},"previousRejectionBonus":5,"waitlist":{"programmer":8,"designer":4},"autoInviteWaitlist":true,"responseHours":48}}';
ALTER TABLE events DISABLE TRIGGER events_archive_guard;
UPDATE events SET settings = DEFAULT WHERE settings = '{}';
ALTER TABLE events ENABLE TRIGGER events_archive_guard;

CREATE TRIGGER fields_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON application_fields FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER criteria_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON evaluation_criteria FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER applications_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON applications FOR EACH ROW EXECUTE FUNCTION protect_archived_child();

-- Son güvence: uygulama kodu hatalı olsa bile kontenjan aşılamaz. Etkinlik satırı kilitlendiği için eş zamanlı kabuller sıraya girer.
CREATE FUNCTION enforce_quota() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE quota integer; used integer;
BEGIN
  IF NEW.status = 'accepted' AND (TG_OP = 'INSERT' OR OLD.status <> 'accepted' OR OLD.category <> NEW.category) THEN
    SELECT CASE NEW.category WHEN 'programmer' THEN programmer_quota ELSE designer_quota END INTO quota FROM events WHERE id = NEW.event_id FOR UPDATE;
    SELECT count(*) INTO used FROM applications WHERE event_id = NEW.event_id AND category = NEW.category AND status = 'accepted' AND id <> NEW.id;
    IF used >= quota THEN RAISE EXCEPTION 'kontenjan dolu' USING ERRCODE = 'check_violation', CONSTRAINT = 'quota_full'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER applications_quota BEFORE INSERT OR UPDATE ON applications FOR EACH ROW EXECUTE FUNCTION enforce_quota();

CREATE FUNCTION check_application_score() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM evaluation_criteria c JOIN application_reviews r ON r.id = NEW.review_id JOIN applications a ON a.id = r.application_id
    WHERE c.id = NEW.criterion_id AND c.event_id = a.event_id AND c.scope = 'application' AND NEW.score BETWEEN c.min_score AND c.max_score
  ) THEN RAISE EXCEPTION 'puan araligi disinda' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER application_scores_range BEFORE INSERT OR UPDATE ON application_scores FOR EACH ROW EXECUTE FUNCTION check_application_score();

-- Her organizatörün puanı 0-100 arasına çevrilir, ortalaması alınır, öncelik puanları eklenir.
CREATE VIEW application_scoreboard AS
SELECT a.id AS application_id, a.event_id, count(t.review_id)::int AS review_count, avg(t.total) AS average_score,
  coalesce((e.settings #>> ARRAY['selection', 'classYearBonus', a.class_year::text])::numeric, 0)
    + CASE WHEN a.previously_rejected THEN (e.settings #>> '{selection,previousRejectionBonus}')::numeric ELSE 0 END AS bonus
FROM applications a
JOIN events e ON e.id = a.event_id
LEFT JOIN LATERAL (
  SELECT r.id AS review_id, sum((s.score - c.min_score) / (c.max_score - c.min_score) * c.weight) AS total
  FROM application_reviews r JOIN application_scores s ON s.review_id = r.id JOIN evaluation_criteria c ON c.id = s.criterion_id
  WHERE r.application_id = a.id GROUP BY r.id
) t ON true
GROUP BY a.id, e.id;
