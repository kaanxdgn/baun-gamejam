import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { API_ROOT, loadEnvFile } from '../config';

const GROUPS: [string, string[]][] = [
  ['Kimlik ve denetim', ['users', 'sessions', 'account_tokens', 'login_throttles', 'app_settings', 'audit_logs', 'role_assignments']],
  ['Etkinlik, tema ve dosya', ['events', 'event_themes', 'event_faqs', 'files', 'file_blobs']],
  ['Bildirim', ['email_templates', 'email_outbox', 'announcements', 'notifications']],
  ['Başvuru ve seçim', ['faculties', 'departments', 'application_fields', 'applications', 'evaluation_criteria', 'application_reviews', 'application_scores', 'selection_decisions', 'invitations']],
  ['Eğitim, hakediş ve yoklama', ['trainings', 'training_staff', 'training_materials', 'training_questions', 'training_answers', 'training_ratings', 'fee_rates', 'earnings', 'earning_adjustments', 'attendance_sessions', 'attendance_qr_tokens', 'attendance_records', 'attendance_changes']],
  ['Takım, Game Jam ve teslim', ['creative_inputs', 'team_generations', 'teams', 'team_members', 'jam_themes', 'deadline_extensions', 'team_tasks', 'devlogs', 'support_requests', 'games', 'game_screenshots', 'game_submissions']],
  ['Jüri ve sonuç', ['jury_evaluations', 'jury_scores', 'awards', 'game_results', 'public_votes']],
  ['Medya, belge ve organizasyon', ['albums', 'media_posts', 'media_tags', 'media_likes', 'media_comments', 'media_reports', 'certificate_templates', 'certificates', 'sponsors', 'budget_categories', 'budget_entries', 'workspaces', 'equipment', 'equipment_allocations', 'catering_plans', 'organizer_tasks']],
];

async function main() {
  loadEnvFile();
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const cols = (await c.query(`SELECT c.table_name t, c.column_name n, c.udt_name d,
      EXISTS (SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey) WHERE i.indisprimary AND i.indrelid = format('public.%I', c.table_name)::regclass AND a.attname = c.column_name) pk
    FROM information_schema.columns c WHERE c.table_schema = 'public' AND EXISTS (SELECT 1 FROM pg_tables t WHERE t.schemaname = 'public' AND t.tablename = c.table_name) ORDER BY c.table_name, c.ordinal_position`)).rows;
  const fks = (await c.query(`SELECT conrelid::regclass::text child, confrelid::regclass::text parent,
      (SELECT string_agg(a.attname, ', ') FROM pg_attribute a WHERE a.attrelid = conrelid AND a.attnum = ANY(conkey)) cols FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace ORDER BY 1, 2, 3`)).rows;
  await c.end();
  const grouped = new Set(GROUPS.flatMap(([, t]) => t));
  const missing = [...new Set(cols.map((r) => r.t))].filter((t) => !grouped.has(t) && t !== 'schema_migrations');
  if (missing.length) throw new Error(`Diyagram grubuna eklenmemiş tablolar: ${missing.join(', ')}`);
  const sections = GROUPS.map(([title, tables]) => {
    const rel = fks.filter((f) => tables.includes(f.child)).map((f) => `  ${f.parent} ||--o{ ${f.child} : "${f.cols}"`);
    const ent = tables.map((t) => `  ${t} {\n${cols.filter((r) => r.t === t).map((r) => `    ${r.d.replace(/^_(.*)/, '$1_array')} ${r.n}${r.pk ? ' PK' : ''}`).join('\n')}\n  }`);
    return `## ${title}\n\n\`\`\`mermaid\nerDiagram\n${[...rel, ...ent].join('\n')}\n\`\`\``;
  });
  writeFileSync(resolve(API_ROOT, '../../docs/er-diyagrami.md'), `# ER diyagramı\n\nBu dosya \`npm run docs:er\` ile çalışan veritabanından üretilir. ${grouped.size} tablo, ${fks.length} yabancı anahtar. Alan ayrıntısı olmayan kutular başka bölümde tanımlıdır.\n\n${sections.join('\n\n')}\n`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
