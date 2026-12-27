-- Eğitim, hakediş ve yoklama kurallarının veritabanı güvenceleri
ALTER TABLE events ALTER COLUMN settings SET DEFAULT '{"visibility":{"people":true,"quota":true,"schedule":true},"selection":{"classYearBonus":{"2":5,"3":5},"previousRejectionBonus":5,"waitlist":{"programmer":8,"designer":4},"autoInviteWaitlist":true,"responseHours":48},"attendance":{"minPercent":70,"latePercent":50,"excused":"exclude","qrSeconds":45}}';
ALTER TABLE events DISABLE TRIGGER events_archive_guard;
UPDATE events SET settings = settings || '{"attendance":{"minPercent":70,"latePercent":50,"excused":"exclude","qrSeconds":45}}' WHERE NOT settings ? 'attendance';
ALTER TABLE events ENABLE TRIGGER events_archive_guard;

CREATE TRIGGER trainings_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON trainings FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER fee_rates_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON fee_rates FOR EACH ROW EXECUTE FUNCTION protect_archived_child();

-- Süresi biten oturumun yok yazılıp uyarıların gönderildiği an
ALTER TABLE attendance_sessions ADD COLUMN processed_at timestamptz;
CREATE INDEX attendance_sessions_due_idx ON attendance_sessions (closes_at) WHERE processed_at IS NULL;
CREATE INDEX attendance_qr_tokens_session_idx ON attendance_qr_tokens (session_id, expires_at);

-- Onaylanmış hakedişin süresi, ücreti ve tutarı ancak aynı transaction içinde düzeltme kaydı yazılmışsa değişir.
-- now() transaction boyunca sabittir; düzeltme kaydının created_at değeri bu yüzden eşleşir.
CREATE FUNCTION protect_approved_earning() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'draft' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' OR NEW.status = 'draft' THEN RAISE EXCEPTION 'onaylanmis hakedis silinemez' USING ERRCODE = 'restrict_violation'; END IF;
  IF (NEW.approved_minutes, NEW.rate_kurus_snapshot, NEW.amount_kurus, NEW.user_id, NEW.training_id, NEW.role) IS DISTINCT FROM (OLD.approved_minutes, OLD.rate_kurus_snapshot, OLD.amount_kurus, OLD.user_id, OLD.training_id, OLD.role)
     AND NOT EXISTS (SELECT 1 FROM earning_adjustments WHERE earning_id = OLD.id AND created_at = now()) THEN
    RAISE EXCEPTION 'onaylanmis hakedis duzeltme kaydi olmadan degistirilemez' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER earnings_guard BEFORE UPDATE OR DELETE ON earnings FOR EACH ROW EXECUTE FUNCTION protect_approved_earning();

-- Devam oranı: mazeretli oturum ayara göre sayılmaz, var veya yok sayılır; geç kalma kısmi sayılır.
CREATE VIEW attendance_summary AS
SELECT t.event_id, r.user_id,
  count(*)::int AS total,
  count(*) FILTER (WHERE r.status = 'present')::int AS present, count(*) FILTER (WHERE r.status = 'late')::int AS late,
  count(*) FILTER (WHERE r.status = 'excused')::int AS excused, count(*) FILTER (WHERE r.status = 'absent')::int AS absent,
  100.0 * sum(CASE r.status WHEN 'present' THEN 1 WHEN 'late' THEN (e.settings #>> '{attendance,latePercent}')::numeric / 100
      WHEN 'excused' THEN CASE WHEN e.settings #>> '{attendance,excused}' = 'present' THEN 1 ELSE 0 END ELSE 0 END)
    / nullif(count(*) FILTER (WHERE r.status <> 'excused' OR e.settings #>> '{attendance,excused}' <> 'exclude'), 0) AS percent
FROM attendance_records r
JOIN attendance_sessions s ON s.id = r.session_id
JOIN trainings t ON t.id = s.training_id AND t.cancelled_at IS NULL
JOIN events e ON e.id = t.event_id
GROUP BY t.event_id, r.user_id;
