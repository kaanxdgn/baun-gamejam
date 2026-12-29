import { Inject, Injectable } from '@nestjs/common';
import type { Role } from '@gj/shared';
import type { Response } from 'express';
import { sql } from 'kysely';
import type { AppRequest, Auth } from '../common/access';
import { hmac, newToken, sha256 } from '../common/crypto';
import { CONFIG, type Config } from '../config';
import { DATABASE, type Database, type Queryable } from '../db/database';

const DAY = 24 * 60 * 60 * 1000;
const ABSOLUTE_MS = 14 * DAY;
export const IDLE_MS = 3 * DAY;

/** Oturum sunucuda durur; çerezde yalnızca rastgele anahtar, veritabanında onun özeti bulunur. */
@Injectable()
export class SessionService {
  private readonly secure: boolean;
  readonly cookieName: string;
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) private readonly config: Config) {
    this.secure = config.NODE_ENV === 'production';
    this.cookieName = this.secure ? '__Host-session' : 'session';
  }

  csrfToken(sessionId: string) { return hmac(this.config.APP_SECRET, `csrf:${sessionId}`); }

  async create(db: Queryable, userId: string, req: AppRequest) {
    const token = newToken();
    const row = await db.insertInto('sessions').values({
      user_id: userId, token_hash: sha256(token), ip: req.ip ?? null,
      user_agent: req.headers['user-agent']?.slice(0, 300) ?? null, expires_at: new Date(Date.now() + ABSOLUTE_MS),
    }).returning('id').executeTakeFirstOrThrow();
    return { id: row.id, token };
  }

  setCookie(res: Response, token: string) {
    res.cookie(this.cookieName, token, { httpOnly: true, secure: this.secure, sameSite: 'lax', path: '/', maxAge: ABSOLUTE_MS });
  }
  clearCookie(res: Response) {
    res.clearCookie(this.cookieName, { httpOnly: true, secure: this.secure, sameSite: 'lax', path: '/' });
  }

  async resolve(req: AppRequest): Promise<Auth | undefined> {
    const token: unknown = req.cookies?.[this.cookieName];
    if (typeof token !== 'string' || token.length > 100) return undefined;
    const row = await this.db.selectFrom('sessions as s').innerJoin('users as u', 'u.id', 's.user_id')
      .select(['s.id', 's.last_seen_at', 'u.id as user_id', 'u.full_name', 'u.must_change_password'])
      .select((eb) => eb.selectFrom('role_assignments as r').whereRef('r.user_id', '=', 'u.id')
        .select(sql<{ role: Role; eventId: string | null }[]>`coalesce(json_agg(json_build_object('role', r.role, 'eventId', r.event_id)), '[]')`.as('v')).as('roles'))
      .where('s.token_hash', '=', sha256(token)).where('s.revoked_at', 'is', null)
      .where('s.expires_at', '>', new Date()).where('s.last_seen_at', '>', new Date(Date.now() - IDLE_MS))
      .where('u.status', '=', 'active').executeTakeFirst();
    if (!row) return undefined;
    // Her istekte yazmamak için en fazla beş dakikada bir güncellenir.
    if (Date.now() - row.last_seen_at.getTime() > 5 * 60_000)
      await this.db.updateTable('sessions').set({ last_seen_at: new Date() }).where('id', '=', row.id).execute();
    return { sessionId: row.id, userId: row.user_id, fullName: row.full_name, mustChangePassword: row.must_change_password, roles: row.roles ?? [] };
  }

  async revokeAll(db: Queryable, userId: string, exceptId?: string) {
    let q = db.updateTable('sessions').set({ revoked_at: new Date() }).where('user_id', '=', userId).where('revoked_at', 'is', null);
    if (exceptId) q = q.where('id', '<>', exceptId);
    await q.execute();
  }
}
