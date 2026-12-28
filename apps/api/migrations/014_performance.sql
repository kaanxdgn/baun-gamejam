-- Yük testinde yavaş çıkan sorguların ve sık izlenen ilişkilerin dizinleri (ölçümler: docs/performans-raporu.md)
CREATE INDEX applications_user_idx ON applications (user_id, created_at);
CREATE INDEX team_members_user_idx ON team_members (user_id);
CREATE INDEX creative_inputs_user_idx ON creative_inputs (user_id);
CREATE INDEX media_posts_author_idx ON media_posts (author_id);
CREATE INDEX media_posts_album_idx ON media_posts (album_id) WHERE album_id IS NOT NULL;
CREATE INDEX media_comments_author_idx ON media_comments (author_id);
CREATE INDEX media_likes_user_idx ON media_likes (user_id);
CREATE INDEX email_outbox_user_idx ON email_outbox (user_id, created_at DESC);
CREATE INDEX awards_winner_idx ON awards (winner_game_id) WHERE winner_game_id IS NOT NULL;
CREATE INDEX earning_adjustments_earning_idx ON earning_adjustments (earning_id);
CREATE INDEX attendance_changes_record_idx ON attendance_changes (record_id);
CREATE INDEX equipment_allocations_team_idx ON equipment_allocations (team_id) WHERE returned_at IS NULL;
CREATE INDEX deadline_extensions_team_idx ON deadline_extensions (team_id) WHERE team_id IS NOT NULL;
