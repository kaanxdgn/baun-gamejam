import { Inject, Injectable } from '@nestjs/common';
import { type EventSettings, type MediaDetail, type MediaList, type MediaPost, type mediaQuery, type MediaReport, type mediaSchema, type moderateSchema, type TagOptions } from '@gj/shared';
import type { Response } from 'express';
import { type RawBuilder, type Selectable, sql } from 'kysely';
import type { z } from 'zod';
import { type Auth, isAdmin, rolesIn } from '../common/access';
import { audit } from '../common/audit';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { DATABASE, type Database, type Queryable, type Trx } from '../db/database';
import type { Events, MediaPosts } from '../db/types';
import { FilesService, type Upload } from '../files/files.service';
import { notify } from '../mail/notices';
import { isOrganizer, lockActiveEvent } from '../training/access';

const PAGE = 24;
type Input = z.infer<typeof mediaSchema>;
const settingsOf = (e: { settings: unknown }) => (e.settings as EventSettings).media;
/** Başvuru sahibi üye sayılmaz; etkinliğe kabul edilenler ve görevliler üyedir. */
const isMember = (a: Auth | undefined, eventId: string) => !!a && (isAdmin(a) || rolesIn(a, eventId).some((r) => r !== 'applicant'));

/**
 * Görünürlük tek yerde: herkese açık ve gizlenmemiş paylaşımı herkes, etkinliğe özel paylaşımı üyeler,
 * gizlenen paylaşımı yalnızca organizatörler görür. Dosyanın kendisi de aynı kuraldan geçer.
 */
@Injectable()
export class MediaService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly files: FilesService) {}

  private posts(db: Queryable, auth?: Auth) {
    return db.selectFrom('media_posts as p').innerJoin('users as u', 'u.id', 'p.author_id').leftJoin('albums as al', 'al.id', 'p.album_id').selectAll('p').select(['u.full_name', 'al.name as album',
      (eb) => eb.selectFrom('media_likes as l').select((x) => x.fn.countAll<string>().as('n')).whereRef('l.post_id', '=', 'p.id').as('likes'),
      (eb) => eb.selectFrom('media_comments as c').select((x) => x.fn.countAll<string>().as('n')).whereRef('c.post_id', '=', 'p.id').where('c.status', '=', 'visible').as('comments'),
      (eb) => eb.exists(eb.selectFrom('media_likes as l').select('l.post_id').whereRef('l.post_id', '=', 'p.id').where('l.user_id', '=', auth?.userId ?? null)).as('liked'),
    ]);
  }
  private async toPosts(rows: (Selectable<MediaPosts> & { full_name: string; album: string | null; likes: string | null; comments: string | null; liked: unknown })[]): Promise<MediaPost[]> {
    const teams = rows.length ? await this.db.selectFrom('media_tags as g').innerJoin('teams as t', 't.id', 'g.team_id').select(['g.post_id', 't.id', 't.name']).where('g.post_id', 'in', rows.map((r) => r.id)).orderBy('t.name').execute() : [];
    return rows.map((p) => ({
      id: p.id, type: p.media_type as 'image' | 'video', caption: p.caption, url: `/api/public/media/${p.id}/file`, thumbUrl: p.thumbnail_file_id && `/api/public/media/${p.id}/thumb`, width: p.width, height: p.height, author: p.full_name, album: p.album,
      isPublic: p.is_public, hidden: p.status !== 'visible', likes: Number(p.likes), comments: Number(p.comments), liked: !!p.liked, createdAt: p.created_at.toISOString(), teams: teams.filter((t) => t.post_id === p.id).map(({ id, name }) => ({ id, name })),
    }));
  }
  private async readable(auth: Auth | undefined, slug: string) {
    const e = await this.db.selectFrom('events').selectAll().where('slug', '=', slug).executeTakeFirst();
    if (!e || (e.status === 'draft' && !isMember(auth, e.id))) throw notFound('Etkinlik bulunamadı.');
    return e;
  }

  async list(auth: Auth | undefined, slug: string, q: z.infer<typeof mediaQuery>): Promise<MediaList> {
    const e = await this.readable(auth, slug);
    const member = isMember(auth, e.id);
    const day = (d: string, add = 0) => new Date(Date.parse(`${d}T00:00:00+03:00`) + add); // Gün sınırı Türkiye saatine göredir.
    const match = sql.join([
      sql`p.event_id = ${e.id} AND p.status = 'visible'`, ...(member ? [] : [sql`p.is_public`]), ...(q.album ? [sql`p.album_id = ${q.album}`] : []), ...(q.type ? [sql`p.media_type = ${q.type}`] : []),
      ...(q.team ? [sql`EXISTS (SELECT 1 FROM media_tags g WHERE g.post_id = p.id AND g.team_id = ${q.team})`] : []), ...(q.from ? [sql`p.created_at >= ${day(q.from)}`] : []), ...(q.to ? [sql`p.created_at < ${day(q.to, 86_400_000)}`] : []),
    ], sql` AND `) as RawBuilder<boolean>;
    const [rows, total, albums] = await Promise.all([
      this.posts(this.db, auth).where(match).orderBy('p.created_at', 'desc').orderBy('p.id').limit(PAGE).offset((q.page - 1) * PAGE).execute(),
      this.db.selectFrom('media_posts as p').select((eb) => eb.fn.countAll<string>().as('n')).where(match).executeTakeFirstOrThrow(),
      this.db.selectFrom('albums as a').leftJoin('media_posts as p', (j) => { const x = j.onRef('p.album_id', '=', 'a.id').on('p.status', '=', 'visible'); return member ? x : x.on('p.is_public', '=', true); }).select(['a.id', 'a.name', (eb) => eb.fn.count<string>('p.id').as('n')]).where('a.event_id', '=', e.id).groupBy('a.id').orderBy('a.name').execute(),
    ]);
    const s = settingsOf(e), manages = !!auth && isOrganizer(auth, e.id);
    return {
      items: await this.toPosts(rows), total: Number(total.n), page: q.page, pageSize: PAGE, albums: albums.filter((a) => member || Number(a.n)).map((a) => ({ id: a.id, name: a.name, count: Number(a.n) })),
      canUpload: member && e.status === 'published' && (s.uploads || manages), canPublish: s.publicPosts === 'members' || manages, canModerate: manages, eventId: e.id, eventName: e.name,
    };
  }

  private async visible(db: Queryable, auth: Auth | undefined, postId: string) {
    const p = await db.selectFrom('media_posts as p').innerJoin('events as e', 'e.id', 'p.event_id').selectAll('p').select('e.status as eventStatus').where('p.id', '=', postId).executeTakeFirst();
    if (!p || p.status === 'removed') throw notFound('Paylaşım bulunamadı.');
    const member = isMember(auth, p.event_id), manages = !!auth && isOrganizer(auth, p.event_id);
    if ((p.status === 'hidden' && !manages) || (!member && (!p.is_public || p.eventStatus === 'draft'))) throw notFound('Paylaşım bulunamadı.');
    return { post: p, member, manages };
  }
  async send(auth: Auth | undefined, postId: string, thumb: boolean, res: Response) {
    const { post: p } = await this.visible(this.db, auth, postId);
    await this.files.sendMedia((thumb && p.thumbnail_file_id) || p.file_id, p.is_public && p.status === 'visible', res);
  }
  /** Kişi etiketleri ve yorumlar yalnızca üyelere gösterilir. */
  async detail(auth: Auth | undefined, postId: string): Promise<MediaDetail> {
    const { post, member, manages } = await this.visible(this.db, auth, postId);
    const [row, people, comments] = await Promise.all([
      this.posts(this.db, auth).where('p.id', '=', postId).executeTakeFirstOrThrow(),
      member ? this.db.selectFrom('media_tags as g').innerJoin('users as u', 'u.id', 'g.user_id').select(['u.id', 'u.full_name as name']).where('g.post_id', '=', postId).orderBy('u.full_name').execute() : [],
      member ? this.db.selectFrom('media_comments as c').innerJoin('users as u', 'u.id', 'c.author_id').select(['c.id', 'c.body', 'c.author_id', 'c.created_at', 'u.full_name']).where('c.post_id', '=', postId).where('c.status', '=', 'visible').orderBy('c.created_at').limit(300).execute() : [],
    ]);
    const [base] = await this.toPosts([row]);
    return { ...base, eventId: post.event_id, albumId: post.album_id, people, commentList: comments.map((c) => ({ id: c.id, author: c.full_name, body: c.body, canDelete: manages || c.author_id === auth?.userId, createdAt: c.created_at.toISOString() })), canEdit: member && (post.author_id === auth?.userId || manages), canModerate: manages, isMember: member, taggedMe: people.some((p) => p.id === auth?.userId), locked: post.eventStatus === 'archived' };
  }

  /** Üyelik uç noktanın rol kuralıyla sağlanır; paylaşımın bu etkinliğe ait olduğu burada denetlenir. */
  private async inEvent(db: Queryable, auth: Auth, eventId: string, postId: string) {
    const r = await this.visible(db, auth, postId);
    if (r.post.event_id !== eventId) throw notFound('Paylaşım bulunamadı.');
    return r;
  }
  /** Beğeni, yorum ve düzenleme arşivde kapalıdır. Silme, etiket kaldırma ve bildirme kişinin hakkı olduğu için açık kalır. */
  private async inActiveEvent(db: Queryable, auth: Auth, eventId: string, postId: string) {
    const r = await this.inEvent(db, auth, eventId, postId);
    if (r.post.eventStatus === 'archived') throw conflict('archived', 'Arşivlenmiş etkinlik değiştirilemez.');
    return r;
  }
  private async check(trx: Trx, auth: Auth, e: Selectable<Events>, m: Input, wasPublic = false) {
    if (m.isPublic && !wasPublic && settingsOf(e).publicPosts === 'organizers' && !isOrganizer(auth, e.id)) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { isPublic: 'Bu etkinlikte herkese açık paylaşımı yalnızca organizatörler yapabilir' });
    if (m.albumId && !(await trx.selectFrom('albums').select('id').where('id', '=', m.albumId).where('event_id', '=', e.id).executeTakeFirst())) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { albumId: 'Albüm bulunamadı' });
  }
  private async writeTags(trx: Trx, auth: Auth, eventId: string, postId: string, m: Input) {
    const [users, teams] = await Promise.all([
      m.users.length ? trx.selectFrom('role_assignments').select('user_id').distinct().where('event_id', '=', eventId).where('role', '<>', 'applicant').where('user_id', 'in', m.users).execute() : [],
      m.teams.length ? trx.selectFrom('teams').select('id').where('event_id', '=', eventId).where('id', 'in', m.teams).execute() : [],
    ]);
    if (users.length !== new Set(m.users).size || teams.length !== new Set(m.teams).size) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { users: 'Yalnızca bu etkinliğin üyeleri ve takımları etiketlenebilir' });
    const old = await trx.selectFrom('media_tags').select('user_id').where('post_id', '=', postId).where('user_id', 'is not', null).execute();
    await trx.deleteFrom('media_tags').where('post_id', '=', postId).execute();
    const rows = [...users.map((u) => ({ post_id: postId, user_id: u.user_id })), ...teams.map((t) => ({ post_id: postId, team_id: t.id }))];
    if (rows.length) await trx.insertInto('media_tags').values(rows).execute();
    const slug = (await trx.selectFrom('events').select('slug').where('id', '=', eventId).executeTakeFirstOrThrow()).slug;
    const fresh = users.map((u) => u.user_id).filter((u) => u !== auth.userId && !old.some((o) => o.user_id === u));
    await notify(trx, { userIds: fresh, eventId, kind: 'media_tag', title: `${auth.fullName} seni bir paylaşımda etiketledi`, body: m.caption, link: `/etkinlik/${slug}/galeri?paylasim=${postId}`, dedupeKey: `tag:${postId}` });
  }

  async create(auth: Auth, eventId: string, m: Input, file: Upload) {
    const media = await this.files.prepareMedia(file);
    return this.db.transaction().execute(async (trx) => {
      const e = await trx.selectFrom('events').selectAll().where('id', '=', eventId).executeTakeFirst();
      if (!e || e.status !== 'published') throw conflict('not_published', 'Paylaşım yalnızca yayındaki etkinlikte yapılabilir.');
      if (!settingsOf(e).uploads && !isOrganizer(auth, eventId)) throw conflict('uploads_closed', 'Bu etkinlikte paylaşım kapalı.');
      await this.check(trx, auth, e, m);
      return this.files.storeMedia(trx, media, { ownerId: auth.userId, eventId }, async (f) => {
        const { id } = await trx.insertInto('media_posts').values({ event_id: eventId, album_id: m.albumId, author_id: auth.userId, file_id: f.fileId, thumbnail_file_id: f.thumbId, media_type: f.type, caption: m.caption, is_public: m.isPublic, width: f.width, height: f.height }).returning('id').executeTakeFirstOrThrow();
        await this.writeTags(trx, auth, eventId, id, m);
        return { id };
      });
    });
  }
  async update(auth: Auth, eventId: string, postId: string, m: Input) {
    await this.db.transaction().execute(async (trx) => {
      const { post, manages } = await this.inActiveEvent(trx, auth, eventId, postId);
      if (post.author_id !== auth.userId && !manages) throw forbidden('Yalnızca kendi paylaşımını düzenleyebilirsin.');
      const e = await trx.selectFrom('events').selectAll().where('id', '=', eventId).executeTakeFirstOrThrow();
      await this.check(trx, auth, e, m, post.is_public);
      const r = await trx.updateTable('media_posts').set({ caption: m.caption, album_id: m.albumId, is_public: m.isPublic }).where('id', '=', postId).where('status', '<>', 'removed').executeTakeFirst();
      if (!r.numUpdatedRows) throw notFound('Paylaşım bulunamadı.');
      await this.writeTags(trx, auth, eventId, postId, m);
    });
  }
  /** Sahibi siler: kayıt kaldırıldı olarak kalır, dosyalar diskten silinir. Arşivde de çalışır; kişi kendi fotoğrafını her zaman kaldırabilir. */
  async remove(auth: Auth, eventId: string, postId: string, ip: string) {
    const ids = await this.db.transaction().execute(async (trx) => {
      const { post, manages } = await this.inEvent(trx, auth, eventId, postId);
      if (post.author_id !== auth.userId && !manages) throw forbidden('Yalnızca kendi paylaşımını silebilirsin.');
      await trx.updateTable('media_posts').set({ status: 'removed', caption: '', is_public: false }).where('id', '=', postId).execute();
      await trx.deleteFrom('media_tags').where('post_id', '=', postId).execute();
      await trx.updateTable('media_reports').set({ resolved_at: new Date(), resolved_by: auth.userId }).where('post_id', '=', postId).where('resolved_at', 'is', null).execute();
      const files = [post.file_id, post.thumbnail_file_id].filter((x): x is string => !!x);
      for (const f of files) await this.files.markDeleted(trx, f);
      if (post.author_id !== auth.userId) await audit(trx, { actorId: auth.userId, action: 'media.removed', eventId, entityType: 'media', entityId: postId, ip });
      return files;
    });
    for (const f of ids) await this.files.purge(f);
  }
  async like(auth: Auth, eventId: string, postId: string, on: boolean) {
    await this.inActiveEvent(this.db, auth, eventId, postId);
    if (on) await this.db.insertInto('media_likes').values({ post_id: postId, user_id: auth.userId }).onConflict((oc) => oc.columns(['post_id', 'user_id']).doNothing()).execute();
    else await this.db.deleteFrom('media_likes').where('post_id', '=', postId).where('user_id', '=', auth.userId).execute();
  }
  async comment(auth: Auth, eventId: string, postId: string, body: string) {
    await this.inActiveEvent(this.db, auth, eventId, postId);
    await this.db.insertInto('media_comments').values({ post_id: postId, author_id: auth.userId, body }).execute();
  }
  async removeComment(auth: Auth, eventId: string, commentId: string, ip: string) {
    const c = await this.db.selectFrom('media_comments as c').innerJoin('media_posts as p', 'p.id', 'c.post_id').select(['c.author_id']).where('c.id', '=', commentId).where('p.event_id', '=', eventId).where('c.status', '=', 'visible').executeTakeFirst();
    if (!c) throw notFound('Yorum bulunamadı.');
    if (c.author_id !== auth.userId && !isOrganizer(auth, eventId)) throw forbidden('Yalnızca kendi yorumunu silebilirsin.');
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('media_comments').set({ status: 'removed' }).where('id', '=', commentId).execute();
      if (c.author_id !== auth.userId) await audit(trx, { actorId: auth.userId, action: 'media.comment_removed', eventId, entityType: 'comment', entityId: commentId, ip });
    });
  }
  /** Etiketlenen kişi, paylaşımın sahibine sormadan kendi etiketini kaldırabilir. */
  async untagMe(auth: Auth, eventId: string, postId: string) {
    await this.inEvent(this.db, auth, eventId, postId);
    await this.db.deleteFrom('media_tags').where('post_id', '=', postId).where('user_id', '=', auth.userId).execute();
  }
  /** Girişli herkes gördüğü paylaşımı bildirebilir; aynı kişi aynı paylaşımı bir kez bildirir. */
  async report(auth: Auth, postId: string, reason: string) {
    const { post } = await this.visible(this.db, auth, postId);
    await this.db.transaction().execute(async (trx) => {
      const r = await trx.insertInto('media_reports').values({ post_id: postId, reporter_id: auth.userId, reason }).onConflict((oc) => oc.columns(['post_id', 'reporter_id']).doNothing()).returning('id').executeTakeFirst();
      if (!r) throw conflict('duplicate', 'Bu paylaşımı daha önce bildirdin. Organizatörler inceleyecek.');
      // Kapatılan her bildirimden sonra anahtar değişir; böylece yeni bildirim organizatöre yeniden haber verilir.
      const { n: closed } = await trx.selectFrom('media_reports').select((eb) => eb.fn.countAll<string>().as('n')).where('post_id', '=', postId).where('resolved_at', 'is not', null).executeTakeFirstOrThrow();
      const organizers = await trx.selectFrom('role_assignments').select('user_id').where('event_id', '=', post.event_id).where('role', '=', 'organizer').execute();
      await notify(trx, { userIds: organizers.map((o) => o.user_id), eventId: post.event_id, kind: 'media_report', title: 'Bir paylaşım bildirildi', body: reason, link: `/panel/etkinlik/${post.event_id}?bolum=medya`, dedupeKey: `report:${postId}:${closed}` });
    });
  }

  // ---- Moderasyon ----
  async reports(auth: Auth, eventId: string): Promise<MediaReport[]> {
    const rows = await this.posts(this.db, auth).where('p.event_id', '=', eventId).where('p.status', '<>', 'removed')
      .where((eb) => eb.or([eb('p.status', '=', 'hidden'), eb.exists(eb.selectFrom('media_reports as r').select('r.id').whereRef('r.post_id', '=', 'p.id').where('r.resolved_at', 'is', null))])).orderBy('p.created_at', 'desc').limit(100).execute();
    if (!rows.length) return [];
    const reports = await this.db.selectFrom('media_reports as r').innerJoin('users as u', 'u.id', 'r.reporter_id').select(['r.post_id', 'r.reason', 'r.created_at', 'u.full_name']).where('r.post_id', 'in', rows.map((r) => r.id)).where('r.resolved_at', 'is', null).orderBy('r.created_at').execute();
    return (await this.toPosts(rows)).map((post, i) => ({ postId: post.id, post, moderationReason: rows[i].moderation_reason, reports: reports.filter((r) => r.post_id === post.id).map((r) => ({ reason: r.reason, reporter: r.full_name, createdAt: r.created_at.toISOString() })) }));
  }
  async moderate(auth: Auth, eventId: string, postId: string, m: z.infer<typeof moderateSchema>, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      const { post } = await this.inEvent(trx, auth, eventId, postId);
      if (m.action !== 'dismiss') {
        // Sahibi o anda silmişse karar uygulanmaz; silinen paylaşım geri gelmez.
        const r = await trx.updateTable('media_posts').set({ status: m.action === 'hide' ? 'hidden' : 'visible', moderation_reason: m.action === 'hide' ? m.reason : null }).where('id', '=', postId).where('status', '<>', 'removed').executeTakeFirst();
        if (!r.numUpdatedRows) throw notFound('Paylaşım bulunamadı.');
      }
      await trx.updateTable('media_reports').set({ resolved_at: new Date(), resolved_by: auth.userId }).where('post_id', '=', postId).where('resolved_at', 'is', null).execute();
      if (m.action === 'hide') await notify(trx, { userIds: [post.author_id], eventId, kind: 'media_hidden', title: 'Bir paylaşımın yayından kaldırıldı', body: m.reason ?? '' });
      await audit(trx, { actorId: auth.userId, action: `media.${m.action}`, eventId, entityType: 'media', entityId: postId, detail: { reason: m.reason }, ip });
    });
  }
  async addAlbum(auth: Auth, eventId: string, name: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const a = await trx.insertInto('albums').values({ event_id: eventId, name }).onConflict((oc) => oc.columns(['event_id', 'name']).doNothing()).returning('id').executeTakeFirst();
      if (!a) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { name: 'Bu adda bir albüm var' });
      await audit(trx, { actorId: auth.userId, action: 'album.created', eventId, entityType: 'album', entityId: a.id, detail: { name }, ip });
    });
  }
  async removeAlbum(auth: Auth, eventId: string, id: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const a = await trx.deleteFrom('albums').where('id', '=', id).where('event_id', '=', eventId).returning('name').executeTakeFirst();
      if (!a) throw notFound('Albüm bulunamadı.');
      await audit(trx, { actorId: auth.userId, action: 'album.removed', eventId, entityType: 'album', entityId: id, detail: { name: a.name }, ip });
    });
  }
  async tagOptions(eventId: string): Promise<TagOptions> {
    const [people, teams] = await Promise.all([
      this.db.selectFrom('role_assignments as r').innerJoin('users as u', 'u.id', 'r.user_id').select(['u.id', 'u.full_name as name']).distinct().where('r.event_id', '=', eventId).where('r.role', '<>', 'applicant').orderBy('u.full_name').execute(),
      this.db.selectFrom('teams').select(['id', 'name']).where('event_id', '=', eventId).orderBy('name').execute(),
    ]);
    return { people, teams };
  }
}
