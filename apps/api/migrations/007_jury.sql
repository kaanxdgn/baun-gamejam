-- Jüri, sonuçlar, halk oylaması
CREATE TYPE evaluation_status AS ENUM ('draft', 'submitted');

CREATE TABLE jury_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL,
  game_id uuid NOT NULL,
  jury_id uuid NOT NULL REFERENCES users,
  status evaluation_status NOT NULL DEFAULT 'draft',
  feedback text NOT NULL DEFAULT '',
  submitted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (game_id, event_id) REFERENCES games (id, event_id),
  UNIQUE (game_id, jury_id),
  UNIQUE (id, event_id),
  CHECK ((status = 'submitted') = (submitted_at IS NOT NULL))
);
CREATE INDEX jury_evaluations_jury_idx ON jury_evaluations (event_id, jury_id);

CREATE TABLE jury_scores (
  evaluation_id uuid NOT NULL,
  event_id uuid NOT NULL,
  criterion_id uuid NOT NULL,
  score numeric(6,2) NOT NULL,
  PRIMARY KEY (evaluation_id, criterion_id),
  FOREIGN KEY (evaluation_id, event_id) REFERENCES jury_evaluations (id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (criterion_id, event_id) REFERENCES evaluation_criteria (id, event_id)
);

-- Onaylanan değerlendirme veritabanında da kilitlidir.
CREATE FUNCTION protect_submitted_evaluation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'submitted' THEN
    RAISE EXCEPTION 'onaylanmis degerlendirme degistirilemez' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER jury_evaluations_lock BEFORE UPDATE OR DELETE ON jury_evaluations FOR EACH ROW EXECUTE FUNCTION protect_submitted_evaluation();
CREATE FUNCTION protect_submitted_scores() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE eid uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.evaluation_id ELSE NEW.evaluation_id END;
BEGIN
  IF EXISTS (SELECT 1 FROM jury_evaluations WHERE id = eid AND status = 'submitted') THEN
    RAISE EXCEPTION 'onaylanmis degerlendirme degistirilemez' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER jury_scores_lock BEFORE INSERT OR UPDATE OR DELETE ON jury_scores FOR EACH ROW EXECUTE FUNCTION protect_submitted_scores();

CREATE TABLE awards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  kind text NOT NULL CHECK (kind IN ('overall', 'criterion', 'public_vote', 'special')),
  criterion_id uuid REFERENCES evaluation_criteria,
  place smallint,
  winner_game_id uuid,
  sort_order integer NOT NULL DEFAULT 0,
  FOREIGN KEY (winner_game_id, event_id) REFERENCES games (id, event_id),
  UNIQUE (event_id, name)
);

CREATE TABLE game_results (
  game_id uuid PRIMARY KEY,
  event_id uuid NOT NULL,
  final_score numeric(8,4) NOT NULL,
  rank integer NOT NULL,
  tie_break_note text,
  calculated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (game_id, event_id) REFERENCES games (id, event_id)
);
CREATE INDEX game_results_rank_idx ON game_results (event_id, rank);

-- Kişi başına etkinlikte tek oy, veritabanı seviyesinde.
CREATE TABLE public_votes (
  event_id uuid NOT NULL,
  voter_id uuid NOT NULL REFERENCES users,
  game_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, voter_id),
  FOREIGN KEY (game_id, event_id) REFERENCES games (id, event_id)
);
CREATE INDEX public_votes_game_idx ON public_votes (game_id);
