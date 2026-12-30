import { z } from 'zod';
import { blankToNull, httpUrl, uuid } from './common';
import type { Category } from './applications';
import type { Criterion } from './event-config';

const reason = z.string().trim().min(5, 'En az 5 karakterlik bir gerekçe yaz').max(500);
const when = z.iso.datetime({ offset: true, error: 'Tarih ve saat seç' });
const text = (max: number) => z.string().trim().max(max, `En fazla ${max} karakter yaz`);
export const reasonSchema = z.object({ reason });

// Yaratıcı girdiler
export const INPUT_TYPES = { word: 'Kelime', color: 'Renk', sentence: 'Cümle' } as const;
export type InputType = keyof typeof INPUT_TYPES;
export const creativeSettingsSchema = z.object({
  deadline: blankToNull(when),
  inputs: z.array(z.object({ key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), label: z.string().trim().min(2, 'Ad yaz').max(60), type: z.enum(Object.keys(INPUT_TYPES) as [InputType]), count: z.coerce.number().int().min(1, 'En az 1').max(10, 'En fazla 10') })).max(10)
    .refine((l) => new Set(l.map((x) => x.key)).size === l.length, 'Aynı girdi iki kez eklenmiş'),
});
export type CreativeSettings = z.infer<typeof creativeSettingsSchema>;
export const creativeSchema = z.object({ values: z.record(z.string().max(40), z.array(z.string().trim().max(300)).max(10)) });
export interface MyCreative { settings: CreativeSettings; values: Record<string, string[]>; editable: boolean; closedReason: string | null }
export interface CreativeProgress { required: number; people: { userId: string; fullName: string; filled: number }[] }

// Takımlar
export const teamSettingsSchema = z.object({ count: z.coerce.number().int().min(1, 'En az 1').max(200), programmers: z.coerce.number().int().min(0).max(20), designers: z.coerce.number().int().min(0).max(20) }).refine((t) => t.programmers + t.designers > 0, { path: ['programmers'], message: 'Takımda en az bir kişi olmalı' });
export type TeamSettings = z.infer<typeof teamSettingsSchema>;
export const applyTeamsSchema = z.object({ generationId: uuid, reason: blankToNull(reason).optional() });
export const moveMemberSchema = z.object({ userId: uuid, teamId: blankToNull(uuid), reason });
export const teamSchema = z.object({ name: z.string().trim().min(2, 'Takım adı yaz').max(60), profile: text(1000), repoUrl: blankToNull(httpUrl) });
export const newTeamSchema = teamSchema.pick({ name: true });
export const dutySchema = z.object({ duty: blankToNull(text(120)) });
export interface ProposedTeam { name: string; members: { userId: string; fullName: string; category: Category }[] }
export interface Generation { id: string; createdAt: string; createdBy: string | null; appliedAt: string | null; reason: string | null; rules: TeamSettings; teams: ProposedTeam[]; extras: number }
export interface TeamMember { id: string; userId: string; fullName: string; category: Category; duty: string | null }
export interface TeamSummary { id: string; name: string; profile: string; logoUrl: string | null; members: TeamMember[] }
export interface TeamAdmin { teams: TeamSummary[]; unassigned: { userId: string; fullName: string; category: Category | null }[]; generations: Generation[]; changes: { fullName: string; team: string; reason: string; at: string }[]; needed: { programmers: number; designers: number }; available: { programmers: number; designers: number } }

// Yarışma
export const jamThemeSchema = z.object({ title: z.string().trim().min(2, 'Temayı yaz').max(200), description: text(3000), revealAt: when });
export const extensionSchema = z.object({ teamId: blankToNull(uuid), newDeadline: when, reason });
export type TaskStatus = 'todo' | 'doing' | 'done';
export const TASK_STATUS: Record<TaskStatus, string> = { todo: 'Yapılacak', doing: 'Yapılıyor', done: 'Bitti' };
export const taskSchema = z.object({ title: z.string().trim().min(2, 'Görevi yaz').max(200), description: text(2000).default(''), assigneeId: blankToNull(uuid), status: z.enum(Object.keys(TASK_STATUS) as [TaskStatus]).default('todo') });
export const devlogSchema = z.object({ title: z.string().trim().min(2, 'Başlık yaz').max(150), body: z.string().trim().min(5, 'Neler yaptığınızı yaz').max(5000) });
export type SupportStatus = 'open' | 'in_progress' | 'resolved';
export const SUPPORT_STATUS: Record<SupportStatus, string> = { open: 'Bekliyor', in_progress: 'İlgileniliyor', resolved: 'Çözüldü' };
export const supportSchema = z.object({ subject: z.string().trim().min(3, 'Konu yaz').max(150), body: z.string().trim().min(5, 'Sorunu anlat').max(3000) });
export const supportUpdateSchema = z.object({ status: z.enum(['in_progress', 'resolved']), resolution: blankToNull(text(3000)).optional() }).refine((v) => v.status !== 'resolved' || !!v.resolution, { path: ['resolution'], message: 'Çözümü kısaca yaz' });
export interface JamInfo { serverNow: string; startsAt: string | null; endsAt: string | null; resultsAt: string | null; rules: string; theme: { title: string; description: string; revealAt: string; revealed: boolean } | null; revealAt: string | null; myTeamId: string | null; myDeadline: string | null; extensions: { team: string | null; oldDeadline: string | null; newDeadline: string; reason: string }[]; catering: { title: string; servedAt: string; notes: string }[] }
export interface Task { id: string; title: string; description: string; assigneeId: string | null; assignee: string | null; status: TaskStatus }
export interface Support { id: string; teamId: string; team: string; subject: string; body: string; author: string; assignee: string | null; status: SupportStatus; resolution: string | null; createdAt: string }
export interface Submission { id: string; versionNo: number; notes: string; sourceUrl: string | null; downloadUrl: string | null; fileName: string | null; sizeBytes: number | null; html5: 'none' | 'pending' | 'ready' | 'failed'; html5Error: string | null; isFinal: boolean; author: string; submittedAt: string }
export interface GameInfo { id: string; name: string; description: string; genre: string | null; engine: string | null; technologies: string[]; instructions: string; videoUrl: string | null; coverUrl: string | null; screenshots: { id: string; url: string }[]; published: boolean }
export interface TeamSpace extends TeamSummary { eventId: string; serverNow: string; isMember: boolean; manages: boolean; repoUrl: string | null; creative: { fullName: string; inputs: { label: string; type: InputType; values: string[] }[] }[]; tasks: Task[]; devlogs: { id: string; title: string; body: string; author: string; mine: boolean; createdAt: string }[]; support: Support[]; game: GameInfo | null; submissions: Submission[]; deadline: string | null; open: boolean; feedback: { text: string; score: number }[]; workspace: string | null; equipment: string[] }
export interface TeamProgress { id: string; name: string; members: number; tasksDone: number; tasksTotal: number; devlogs: number; lastDevlogAt: string | null; openSupport: number; versions: number; finalVersion: number | null; lastSubmissionAt: string | null; deadline: string | null; gameId: string | null; gameName: string | null; published: boolean }

// Oyun ve teslim
export const GAME_MAX_BYTES = 50 * 1024 * 1024;
export const gameSchema = z.object({
  name: z.string().trim().min(2, 'Oyunun adını yaz').max(120), description: z.string().trim().min(10, 'En az 10 karakterlik bir açıklama yaz').max(5000), genre: blankToNull(text(80)), engine: blankToNull(text(80)),
  technologies: z.array(z.string().trim().min(1).max(40)).max(15, 'En fazla 15 teknoloji yaz'), instructions: text(3000), videoUrl: blankToNull(httpUrl),
});
export const submissionSchema = z.object({ notes: text(3000), sourceUrl: blankToNull(httpUrl), downloadUrl: blankToNull(httpUrl), html5: z.boolean().default(false) });
export const publishSchema = z.object({ published: z.boolean() });
export interface PublicGame extends GameInfo { slug: string; team: string; teamLogoUrl: string | null }
export interface PublicGameDetail extends PublicGame { eventName: string; eventSlug: string; members: { fullName: string; duty: string | null; category: Category }[]; download: { fileUrl: string | null; link: string | null; sourceUrl: string | null; version: number } | null; playable: boolean; awards: string[] }

// Jüri ve sonuç
export const evaluationSchema = z.object({ scores: z.record(uuid, z.coerce.number()), feedback: text(5000), submit: z.boolean() });
export interface JuryGame extends GameInfo { team: string; submission: Submission | null; repoUrl: string | null; playable: boolean; status: 'none' | 'draft' | 'submitted'; /** Jüri üyesi bu takımda yer almış; oyunu değerlendiremez. */ conflict: boolean }
export interface JuryGameDetail extends JuryGame { criteria: Criterion[]; scores: Record<string, number>; feedback: string; canEdit: boolean }
export interface JuryProgress { jurors: { userId: string; fullName: string; submitted: number; draft: number; total: number }[]; games: { id: string; name: string; submitted: number }[]; missing: number; open: boolean }
export const AWARD_KINDS = { overall: 'Genel sıralama', criterion: 'Kriter birincisi', public_vote: 'Halkın favorisi', special: 'Özel ödül' } as const;
export type AwardKind = keyof typeof AWARD_KINDS;
export const awardsSchema = z.object({ awards: z.array(z.object({
  name: z.string().trim().min(2, 'Ödül adı yaz').max(120), description: text(500).default(''), kind: z.enum(Object.keys(AWARD_KINDS) as [AwardKind]), place: blankToNull(z.coerce.number().int().min(1).max(50)).optional(), criterionId: blankToNull(uuid).optional(), winnerGameId: blankToNull(uuid).optional(),
})).max(30) }).superRefine((v, ctx) => v.awards.forEach((a, i) => {
  if (a.kind === 'overall' && !a.place) ctx.addIssue({ code: 'custom', path: ['awards', i, 'place'], message: 'Kaçıncılık olduğunu yaz' });
  if (a.kind === 'criterion' && !a.criterionId) ctx.addIssue({ code: 'custom', path: ['awards', i, 'criterionId'], message: 'Kriter seç' });
  if (v.awards.findIndex((b) => b.name.toLocaleLowerCase('tr') === a.name.toLocaleLowerCase('tr')) !== i) ctx.addIssue({ code: 'custom', path: ['awards', i, 'name'], message: 'Bu adda bir ödül var' });
}));
export const calculateSchema = z.object({ allowMissing: z.boolean().default(false) });
export const votingSettingsSchema = z.object({ enabled: z.boolean(), startsAt: blankToNull(when), endsAt: blankToNull(when), audience: z.enum(['all', 'members']) }).superRefine((v, ctx) => {
  if (!v.enabled) return;
  if (!v.startsAt) ctx.addIssue({ code: 'custom', path: ['startsAt'], message: 'Başlangıç seç' });
  if (!v.endsAt || (v.startsAt && Date.parse(v.endsAt) <= Date.parse(v.startsAt))) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Bitiş, başlangıçtan sonra olmalı' });
});
export const jurySettingsSchema = z.object({ tieBreak: z.enum(['criteria', 'shared']) });
export const voteSchema = z.object({ gameId: uuid });
export interface Award { name: string; description: string; kind: AwardKind; place: number | null; criterionId: string | null; winnerGameId: string | null; winner: string | null; winnerSlug?: string }
export interface ResultRow { gameId: string; name: string; slug: string; team: string; rank: number; score: number; note: string | null }
export interface ResultsAdmin { results: ResultRow[]; awards: Award[]; games: { id: string; name: string }[]; calculatedAt: string | null; finalizedAt: string | null; resultsAt: string | null; votes: { gameId: string; name: string; votes: number }[]; votingOpen: boolean }
export interface PublicResults { results: ResultRow[]; awards: Award[] }
export interface VoteState { open: boolean; canVote: boolean; myVote: string | null; endsAt: string | null }
