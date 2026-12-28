# ER diyagramı

Bu dosya `npm run docs:er` ile çalışan veritabanından üretilir. 71 tablo, 147 yabancı anahtar. Alan ayrıntısı olmayan kutular başka bölümde tanımlıdır.

## Kimlik ve denetim

```mermaid
erDiagram
  users ||--o{ account_tokens : "user_id"
  users ||--o{ app_settings : "updated_by"
  events ||--o{ audit_logs : "event_id"
  users ||--o{ audit_logs : "actor_id"
  events ||--o{ role_assignments : "event_id"
  users ||--o{ role_assignments : "granted_by"
  users ||--o{ role_assignments : "user_id"
  users ||--o{ sessions : "user_id"
  files ||--o{ users : "avatar_file_id"
  users {
    uuid id PK
    citext email
    text full_name
    text phone
    text bio
    text github_url
    text portfolio_url
    uuid avatar_file_id
    text password_hash
    bool must_change_password
    user_status status
    timestamptz email_verified_at
    timestamptz created_at
    timestamptz updated_at
    timestamptz erased_at
  }
  sessions {
    uuid id PK
    bytea token_hash
    uuid user_id
    text ip
    text user_agent
    timestamptz created_at
    timestamptz last_seen_at
    timestamptz expires_at
    timestamptz revoked_at
  }
  account_tokens {
    uuid id PK
    uuid user_id
    token_purpose purpose
    bytea token_hash
    timestamptz expires_at
    timestamptz used_at
    timestamptz created_at
  }
  login_throttles {
    text key PK
    int4 attempts
    timestamptz window_started_at
  }
  app_settings {
    text key PK
    jsonb value
    uuid updated_by
    timestamptz updated_at
  }
  audit_logs {
    int8 id PK
    uuid actor_id
    uuid event_id
    text action
    text entity_type
    text entity_id
    jsonb detail
    text ip
    timestamptz created_at
  }
  role_assignments {
    uuid id PK
    uuid user_id
    role_name role
    uuid event_id
    uuid granted_by
    timestamptz created_at
  }
```

## Etkinlik, tema ve dosya

```mermaid
erDiagram
  events ||--o{ event_faqs : "event_id"
  events ||--o{ event_themes : "event_id"
  files ||--o{ event_themes : "background_file_id"
  files ||--o{ event_themes : "cover_file_id"
  files ||--o{ event_themes : "logo_file_id"
  events ||--o{ events : "copied_from"
  users ||--o{ events : "created_by"
  events ||--o{ files : "event_id"
  users ||--o{ files : "owner_id"
  events {
    uuid id PK
    text slug
    text name
    int2 year
    text tagline
    text description
    text location
    citext contact_email
    text contact_phone
    text rules
    event_status status
    timestamptz application_starts_at
    timestamptz application_ends_at
    timestamptz confirmation_deadline
    timestamptz training_starts_at
    timestamptz training_ends_at
    timestamptz jam_starts_at
    timestamptz jam_ends_at
    timestamptz results_at
    int4 programmer_quota
    int4 designer_quota
    jsonb settings
    uuid copied_from
    int4 version
    uuid created_by
    timestamptz published_at
    timestamptz archived_at
    timestamptz created_at
    timestamptz updated_at
    timestamptz results_finalized_at
  }
  event_themes {
    uuid event_id PK
    uuid logo_file_id
    uuid cover_file_id
    uuid background_file_id
    text color_primary
    text color_accent
    text color_surface
    text color_text
    text font_heading
    text font_body
    jsonb layout
    timestamptz updated_at
  }
  event_faqs {
    uuid id PK
    uuid event_id
    text question
    text answer
    int4 sort_order
  }
  files {
    uuid id PK
    uuid owner_id
    uuid event_id
    file_visibility visibility
    text purpose
    text original_name
    text storage_key
    text mime_type
    int8 size_bytes
    bytea sha256
    timestamptz created_at
    timestamptz deleted_at
  }
  file_blobs {
    text storage_key PK
    bytea data
  }
```

## Bildirim

```mermaid
erDiagram
  events ||--o{ announcements : "event_id"
  users ||--o{ announcements : "created_by"
  events ||--o{ email_outbox : "event_id"
  users ||--o{ email_outbox : "user_id"
  events ||--o{ email_templates : "event_id"
  users ||--o{ email_templates : "updated_by"
  events ||--o{ notifications : "event_id"
  users ||--o{ notifications : "user_id"
  email_templates {
    uuid id PK
    uuid event_id
    text key
    text subject
    text body
    uuid updated_by
    timestamptz updated_at
  }
  email_outbox {
    uuid id PK
    uuid event_id
    uuid user_id
    citext to_email
    text template_key
    jsonb params
    text dedupe_key
    email_status status
    int4 attempts
    timestamptz next_attempt_at
    text last_error
    timestamptz sent_at
    timestamptz created_at
  }
  announcements {
    uuid id PK
    uuid event_id
    text title
    text body
    role_name_array audience
    bool is_public
    timestamptz publish_at
    timestamptz dispatched_at
    uuid created_by
    timestamptz created_at
    bool send_email
  }
  notifications {
    uuid id PK
    uuid user_id
    uuid event_id
    text kind
    text title
    text body
    text link
    text dedupe_key
    timestamptz read_at
    timestamptz created_at
  }
```

## Başvuru ve seçim

```mermaid
erDiagram
  events ||--o{ application_fields : "event_id"
  applications ||--o{ application_reviews : "application_id"
  users ||--o{ application_reviews : "reviewer_id"
  application_reviews ||--o{ application_scores : "review_id"
  evaluation_criteria ||--o{ application_scores : "criterion_id"
  departments ||--o{ applications : "faculty_id, department_id"
  events ||--o{ applications : "event_id"
  files ||--o{ applications : "transcript_file_id"
  users ||--o{ applications : "student_verified_by"
  users ||--o{ applications : "user_id"
  faculties ||--o{ departments : "faculty_id"
  events ||--o{ evaluation_criteria : "event_id"
  applications ||--o{ invitations : "application_id"
  applications ||--o{ selection_decisions : "application_id"
  users ||--o{ selection_decisions : "decided_by"
  faculties {
    uuid id PK
    text name
    bool is_active
  }
  departments {
    uuid id PK
    uuid faculty_id
    text name
    bool is_active
  }
  application_fields {
    uuid id PK
    uuid event_id
    text key
    text label
    text field_type
    jsonb options
    bool is_required
    bool is_enabled
    int4 sort_order
  }
  applications {
    uuid id PK
    uuid event_id
    uuid user_id
    text full_name
    text student_no
    text phone
    citext email
    uuid faculty_id
    uuid department_id
    int2 class_year
    numeric gpa
    participant_category category
    uuid transcript_file_id
    text github_url
    text portfolio_url
    text experience
    text tools
    text motivation
    jsonb extra
    application_status status
    bool previously_rejected
    timestamptz student_verified_at
    uuid student_verified_by
    int4 waitlist_rank
    int4 version
    timestamptz created_at
    timestamptz updated_at
    timestamptz anonymized_at
  }
  evaluation_criteria {
    uuid id PK
    uuid event_id
    criterion_scope scope
    text name
    text description
    numeric min_score
    numeric max_score
    numeric weight
    int4 sort_order
  }
  application_reviews {
    uuid id PK
    uuid application_id
    uuid reviewer_id
    text private_note
    timestamptz updated_at
  }
  application_scores {
    uuid review_id PK
    uuid criterion_id PK
    numeric score
  }
  selection_decisions {
    uuid id PK
    uuid application_id
    application_status from_status
    application_status to_status
    bool is_manual
    text reason
    uuid decided_by
    timestamptz created_at
  }
  invitations {
    uuid id PK
    uuid application_id
    invitation_status status
    timestamptz respond_by
    timestamptz responded_at
    timestamptz created_at
  }
```

## Eğitim, hakediş ve yoklama

```mermaid
erDiagram
  attendance_records ||--o{ attendance_changes : "record_id"
  users ||--o{ attendance_changes : "changed_by"
  attendance_sessions ||--o{ attendance_qr_tokens : "session_id"
  attendance_sessions ||--o{ attendance_records : "session_id"
  users ||--o{ attendance_records : "recorded_by"
  users ||--o{ attendance_records : "user_id"
  trainings ||--o{ attendance_sessions : "training_id"
  users ||--o{ attendance_sessions : "created_by"
  earnings ||--o{ earning_adjustments : "earning_id"
  users ||--o{ earning_adjustments : "adjusted_by"
  trainings ||--o{ earnings : "training_id"
  users ||--o{ earnings : "approved_by"
  users ||--o{ earnings : "user_id"
  events ||--o{ fee_rates : "event_id"
  trainings ||--o{ fee_rates : "event_id, training_id"
  users ||--o{ fee_rates : "updated_by"
  users ||--o{ fee_rates : "user_id"
  training_questions ||--o{ training_answers : "question_id"
  users ||--o{ training_answers : "author_id"
  files ||--o{ training_materials : "file_id"
  trainings ||--o{ training_materials : "training_id"
  users ||--o{ training_materials : "created_by"
  trainings ||--o{ training_questions : "training_id"
  users ||--o{ training_questions : "author_id"
  trainings ||--o{ training_ratings : "training_id"
  users ||--o{ training_ratings : "user_id"
  trainings ||--o{ training_staff : "training_id"
  users ||--o{ training_staff : "user_id"
  events ||--o{ trainings : "event_id"
  trainings {
    uuid id PK
    uuid event_id
    text title
    text description
    text location
    timestamptz starts_at
    timestamptz ends_at
    timestamptz cancelled_at
    int4 version
    timestamptz created_at
    timestamptz updated_at
  }
  training_staff {
    uuid training_id PK
    uuid user_id PK
    staff_role role
  }
  training_materials {
    uuid id PK
    uuid training_id
    text kind
    text title
    text body
    text url
    uuid file_id
    uuid created_by
    timestamptz created_at
  }
  training_questions {
    uuid id PK
    uuid training_id
    uuid author_id
    text body
    timestamptz created_at
  }
  training_answers {
    uuid id PK
    uuid question_id
    uuid author_id
    text body
    timestamptz created_at
  }
  training_ratings {
    uuid training_id PK
    uuid user_id PK
    int2 rating
    text comment
    timestamptz created_at
  }
  fee_rates {
    uuid id PK
    uuid event_id
    uuid user_id
    uuid training_id
    staff_role role
    int8 hourly_rate_kurus
    uuid updated_by
    timestamptz updated_at
  }
  earnings {
    uuid id PK
    uuid training_id
    uuid user_id
    staff_role role
    int4 planned_minutes
    int4 actual_minutes
    int4 approved_minutes
    int8 rate_kurus_snapshot
    int8 amount_kurus
    earning_status status
    uuid approved_by
    timestamptz approved_at
    timestamptz paid_at
    text payment_note
    int4 version
  }
  earning_adjustments {
    uuid id PK
    uuid earning_id
    jsonb old_values
    jsonb new_values
    text reason
    uuid adjusted_by
    timestamptz created_at
  }
  attendance_sessions {
    uuid id PK
    uuid training_id
    text label
    timestamptz starts_at
    timestamptz late_after
    timestamptz closes_at
    uuid created_by
    timestamptz processed_at
  }
  attendance_qr_tokens {
    uuid id PK
    uuid session_id
    bytea token_hash
    timestamptz expires_at
  }
  attendance_records {
    uuid id PK
    uuid session_id
    uuid user_id
    attendance_status status
    text source
    text note
    uuid recorded_by
    timestamptz recorded_at
  }
  attendance_changes {
    int8 id PK
    uuid record_id
    attendance_status old_status
    attendance_status new_status
    text reason
    uuid changed_by
    timestamptz created_at
  }
```

## Takım, Game Jam ve teslim

```mermaid
erDiagram
  events ||--o{ creative_inputs : "event_id"
  users ||--o{ creative_inputs : "user_id"
  events ||--o{ deadline_extensions : "event_id"
  teams ||--o{ deadline_extensions : "team_id"
  users ||--o{ deadline_extensions : "created_by"
  teams ||--o{ devlogs : "team_id"
  users ||--o{ devlogs : "author_id"
  files ||--o{ game_screenshots : "file_id"
  games ||--o{ game_screenshots : "game_id"
  files ||--o{ game_submissions : "build_file_id"
  games ||--o{ game_submissions : "game_id"
  users ||--o{ game_submissions : "submitted_by"
  files ||--o{ games : "cover_file_id"
  teams ||--o{ games : "event_id, team_id"
  users ||--o{ games : "published_by"
  events ||--o{ jam_themes : "event_id"
  teams ||--o{ support_requests : "team_id"
  users ||--o{ support_requests : "assigned_to"
  users ||--o{ support_requests : "created_by"
  events ||--o{ team_generations : "event_id"
  users ||--o{ team_generations : "created_by"
  teams ||--o{ team_members : "team_id, event_id"
  users ||--o{ team_members : "user_id"
  teams ||--o{ team_tasks : "team_id"
  users ||--o{ team_tasks : "assignee_id"
  users ||--o{ team_tasks : "created_by"
  events ||--o{ teams : "event_id"
  files ||--o{ teams : "logo_file_id"
  team_generations ||--o{ teams : "generation_id"
  creative_inputs {
    uuid id PK
    uuid event_id
    uuid user_id
    text kind
    int2 position
    text value
    timestamptz updated_at
  }
  team_generations {
    uuid id PK
    uuid event_id
    text seed
    jsonb rules
    jsonb proposal
    timestamptz applied_at
    uuid created_by
    timestamptz created_at
    text reason
  }
  teams {
    uuid id PK
    uuid event_id
    text name
    text profile
    uuid logo_file_id
    text repo_url
    uuid generation_id
    timestamptz created_at
  }
  team_members {
    uuid id PK
    uuid team_id
    uuid event_id
    uuid user_id
    participant_category category
    text duty
    timestamptz joined_at
    timestamptz left_at
    text change_reason
  }
  jam_themes {
    uuid event_id PK
    text title
    text description
    timestamptz reveal_at
  }
  deadline_extensions {
    uuid id PK
    uuid event_id
    uuid team_id
    timestamptz new_deadline
    text reason
    uuid created_by
    timestamptz created_at
    timestamptz old_deadline
  }
  team_tasks {
    uuid id PK
    uuid team_id
    text title
    text description
    uuid assignee_id
    task_status status
    uuid created_by
    timestamptz created_at
    timestamptz updated_at
  }
  devlogs {
    uuid id PK
    uuid team_id
    uuid author_id
    text title
    text body
    timestamptz created_at
  }
  support_requests {
    uuid id PK
    uuid team_id
    uuid created_by
    uuid assigned_to
    text subject
    text body
    support_status status
    text resolution
    timestamptz created_at
    timestamptz updated_at
  }
  games {
    uuid id PK
    uuid event_id
    uuid team_id
    text slug
    text name
    text description
    text genre
    text engine
    text_array technologies
    text instructions
    text video_url
    uuid cover_file_id
    timestamptz published_at
    uuid published_by
    timestamptz created_at
    timestamptz updated_at
  }
  game_screenshots {
    uuid game_id PK
    uuid file_id PK
    int4 sort_order
  }
  game_submissions {
    uuid id PK
    uuid game_id
    int4 version_no
    text notes
    text source_url
    text download_url
    uuid build_file_id
    bool is_final
    uuid submitted_by
    timestamptz submitted_at
    html5_status html5_status
    text html5_error
  }
```

## Jüri ve sonuç

```mermaid
erDiagram
  evaluation_criteria ||--o{ awards : "criterion_id"
  events ||--o{ awards : "event_id"
  games ||--o{ awards : "event_id, winner_game_id"
  games ||--o{ game_results : "game_id, event_id"
  games ||--o{ jury_evaluations : "event_id, game_id"
  users ||--o{ jury_evaluations : "jury_id"
  evaluation_criteria ||--o{ jury_scores : "event_id, criterion_id"
  jury_evaluations ||--o{ jury_scores : "evaluation_id, event_id"
  games ||--o{ public_votes : "event_id, game_id"
  users ||--o{ public_votes : "voter_id"
  jury_evaluations {
    uuid id PK
    uuid event_id
    uuid game_id
    uuid jury_id
    evaluation_status status
    text feedback
    timestamptz submitted_at
    timestamptz updated_at
  }
  jury_scores {
    uuid evaluation_id PK
    uuid event_id
    uuid criterion_id PK
    numeric score
  }
  awards {
    uuid id PK
    uuid event_id
    text name
    text description
    text kind
    uuid criterion_id
    int2 place
    uuid winner_game_id
    int4 sort_order
  }
  game_results {
    uuid game_id PK
    uuid event_id
    numeric final_score
    int4 rank
    text tie_break_note
    timestamptz calculated_at
  }
  public_votes {
    uuid event_id PK
    uuid voter_id PK
    uuid game_id
    timestamptz created_at
  }
```

## Medya, belge ve organizasyon

```mermaid
erDiagram
  events ||--o{ albums : "event_id"
  events ||--o{ budget_categories : "event_id"
  budget_categories ||--o{ budget_entries : "event_id, category_id"
  events ||--o{ budget_entries : "event_id"
  sponsors ||--o{ budget_entries : "event_id, sponsor_id"
  users ||--o{ budget_entries : "created_by"
  events ||--o{ catering_plans : "event_id"
  events ||--o{ certificate_templates : "event_id"
  awards ||--o{ certificates : "award_id"
  events ||--o{ certificates : "event_id"
  users ||--o{ certificates : "revoked_by"
  users ||--o{ certificates : "user_id"
  events ||--o{ equipment : "event_id"
  equipment ||--o{ equipment_allocations : "equipment_id"
  teams ||--o{ equipment_allocations : "team_id"
  workspaces ||--o{ equipment_allocations : "workspace_id"
  media_posts ||--o{ media_comments : "post_id"
  users ||--o{ media_comments : "author_id"
  media_posts ||--o{ media_likes : "post_id"
  users ||--o{ media_likes : "user_id"
  albums ||--o{ media_posts : "album_id"
  events ||--o{ media_posts : "event_id"
  files ||--o{ media_posts : "file_id"
  files ||--o{ media_posts : "thumbnail_file_id"
  users ||--o{ media_posts : "author_id"
  media_posts ||--o{ media_reports : "post_id"
  users ||--o{ media_reports : "reporter_id"
  users ||--o{ media_reports : "resolved_by"
  media_posts ||--o{ media_tags : "post_id"
  teams ||--o{ media_tags : "team_id"
  users ||--o{ media_tags : "user_id"
  events ||--o{ organizer_tasks : "event_id"
  users ||--o{ organizer_tasks : "assignee_id"
  users ||--o{ organizer_tasks : "created_by"
  events ||--o{ sponsors : "event_id"
  files ||--o{ sponsors : "logo_file_id"
  events ||--o{ workspaces : "event_id"
  teams ||--o{ workspaces : "team_id"
  albums {
    uuid id PK
    uuid event_id
    text name
  }
  media_posts {
    uuid id PK
    uuid event_id
    uuid album_id
    uuid author_id
    uuid file_id
    uuid thumbnail_file_id
    text media_type
    text caption
    bool is_public
    media_status status
    timestamptz created_at
    int4 width
    int4 height
    text moderation_reason
  }
  media_tags {
    uuid id PK
    uuid post_id
    uuid user_id
    uuid team_id
  }
  media_likes {
    uuid post_id PK
    uuid user_id PK
    timestamptz created_at
  }
  media_comments {
    uuid id PK
    uuid post_id
    uuid author_id
    text body
    media_status status
    timestamptz created_at
  }
  media_reports {
    uuid id PK
    uuid post_id
    uuid reporter_id
    text reason
    timestamptz resolved_at
    uuid resolved_by
    timestamptz created_at
  }
  certificate_templates {
    uuid id PK
    uuid event_id
    certificate_kind kind
    text title
    text body
    jsonb conditions
    jsonb design
    timestamptz auto_issued_at
  }
  certificates {
    uuid id PK
    uuid event_id
    uuid user_id
    certificate_kind kind
    uuid award_id
    text serial_no
    text holder_name
    text title
    text body
    timestamptz issued_at
    timestamptz revoked_at
    uuid revoked_by
    text revoke_reason
  }
  sponsors {
    uuid id PK
    uuid event_id
    text name
    uuid logo_file_id
    text website
    text tier
    int8 cash_kurus
    text in_kind
    int4 sort_order
  }
  budget_categories {
    uuid id PK
    uuid event_id
    text name
    int8 planned_kurus
  }
  budget_entries {
    uuid id PK
    uuid event_id
    uuid category_id
    text direction
    int8 amount_kurus
    text description
    date occurred_on
    uuid sponsor_id
    uuid created_by
    timestamptz created_at
  }
  workspaces {
    uuid id PK
    uuid event_id
    text name
    int4 capacity
    uuid team_id
  }
  equipment {
    uuid id PK
    uuid event_id
    text name
    text serial_no
    text notes
  }
  equipment_allocations {
    uuid id PK
    uuid equipment_id
    uuid team_id
    uuid workspace_id
    timestamptz allocated_at
    timestamptz returned_at
  }
  catering_plans {
    uuid id PK
    uuid event_id
    timestamptz served_at
    text title
    int4 headcount
    text notes
  }
  organizer_tasks {
    uuid id PK
    uuid event_id
    text title
    text description
    uuid assignee_id
    timestamptz due_at
    task_status status
    uuid created_by
    timestamptz created_at
  }
```
