-- Yaratıcı girdi, takım, yarışma, teslim ve jüri kurallarının veritabanı güvenceleri
DO $$
DECLARE extra jsonb := '{"creative":{"deadline":null,"inputs":[{"key":"kavram","label":"Kavram","type":"word","count":2},{"key":"renk","label":"Renk","type":"color","count":2},{"key":"cumle","label":"Cümle","type":"sentence","count":1}]},"teams":{"count":8,"programmers":2,"designers":1},"jury":{"tieBreak":"criteria"},"voting":{"enabled":false,"startsAt":null,"endsAt":null,"audience":"all"}}';
  base jsonb := '{"visibility":{"people":true,"quota":true,"schedule":true},"selection":{"classYearBonus":{"2":5,"3":5},"previousRejectionBonus":5,"waitlist":{"programmer":8,"designer":4},"autoInviteWaitlist":true,"responseHours":48},"attendance":{"minPercent":70,"latePercent":50,"excused":"exclude","qrSeconds":45}}';
BEGIN
  EXECUTE format('ALTER TABLE events ALTER COLUMN settings SET DEFAULT %L::jsonb', base || extra);
  ALTER TABLE events DISABLE TRIGGER events_archive_guard;
  UPDATE events SET settings = extra || settings;
  ALTER TABLE events ENABLE TRIGGER events_archive_guard;
END $$;

-- Girdi türleri artık etkinlik ayarından gelir.
ALTER TABLE creative_inputs DROP CONSTRAINT creative_inputs_kind_check, DROP CONSTRAINT creative_inputs_check;
ALTER TABLE creative_inputs ADD CHECK (kind ~ '^[a-z][a-z0-9_]{0,39}$');

ALTER TABLE events ADD COLUMN results_finalized_at timestamptz;
ALTER TABLE team_generations ADD COLUMN reason text;
ALTER TABLE deadline_extensions ADD COLUMN old_deadline timestamptz;

CREATE TYPE html5_status AS ENUM ('none', 'pending', 'ready', 'failed');
ALTER TABLE game_submissions ADD COLUMN html5_status html5_status NOT NULL DEFAULT 'none', ADD COLUMN html5_error text;
ALTER TABLE game_submissions DROP COLUMN is_html5;
CREATE INDEX game_submissions_pending_idx ON game_submissions (submitted_at) WHERE html5_status = 'pending';

CREATE TRIGGER teams_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON teams FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER team_members_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON team_members FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER jam_themes_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON jam_themes FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER games_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON games FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER awards_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON awards FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER game_results_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON game_results FOR EACH ROW EXECUTE FUNCTION protect_archived_child();
CREATE TRIGGER public_votes_archive_guard BEFORE INSERT OR UPDATE OR DELETE ON public_votes FOR EACH ROW EXECUTE FUNCTION protect_archived_child();

-- Katılımcı rolü hangi yoldan silinirse silinsin takım üyeliği de aynı işlemde biter.
CREATE FUNCTION end_team_membership() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE team_members SET left_at = now(), change_reason = coalesce(change_reason, 'Katılımcı etkinlikten ayrıldı') WHERE event_id = OLD.event_id AND user_id = OLD.user_id AND left_at IS NULL;
  RETURN OLD;
END $$;
CREATE TRIGGER participant_left AFTER DELETE ON role_assignments FOR EACH ROW WHEN (OLD.role = 'participant') EXECUTE FUNCTION end_team_membership();

CREATE FUNCTION team_deadline(target_team uuid) RETURNS timestamptz LANGUAGE sql STABLE AS $$
  SELECT greatest(e.jam_ends_at, max(x.new_deadline)) FROM teams t JOIN events e ON e.id = t.event_id LEFT JOIN deadline_extensions x ON x.team_id = t.id WHERE t.id = target_team GROUP BY e.jam_ends_at
$$;

-- Son güvence: süre dışında teslim satırı oluşamaz.
CREATE FUNCTION enforce_submission_window() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE starts timestamptz; ends timestamptz;
BEGIN
  SELECT e.jam_starts_at, team_deadline(g.team_id) INTO starts, ends FROM games g JOIN events e ON e.id = g.event_id WHERE g.id = NEW.game_id;
  IF starts IS NULL OR ends IS NULL OR NEW.submitted_at < starts OR NEW.submitted_at >= ends THEN
    RAISE EXCEPTION 'teslim suresi disinda' USING ERRCODE = 'check_violation', CONSTRAINT = 'submission_window';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER game_submissions_window BEFORE INSERT ON game_submissions FOR EACH ROW EXECUTE FUNCTION enforce_submission_window();

CREATE FUNCTION check_jury_score() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM evaluation_criteria c WHERE c.id = NEW.criterion_id AND c.event_id = NEW.event_id AND c.scope = 'jury' AND NEW.score BETWEEN c.min_score AND c.max_score) THEN
    RAISE EXCEPTION 'puan araligi disinda' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER jury_scores_range BEFORE INSERT OR UPDATE ON jury_scores FOR EACH ROW EXECUTE FUNCTION check_jury_score();
