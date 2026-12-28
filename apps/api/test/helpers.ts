import type { Role } from '@gj/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app';
import { InvitationWorker } from '../src/applications/invitation.worker';
import { AttendanceWorker } from '../src/training/attendance.service';
import { CertificateWorker } from '../src/certificates/certificates.service';
import { hashPassword } from '../src/common/crypto';
import { readConfig } from '../src/config';
import { DATABASE, type Database } from '../src/db/database';
import { AnnouncementWorker, ReminderWorker } from '../src/notices/notices.worker';
import { PrivacyService } from '../src/privacy/privacy.service';
import { MailWorker } from '../src/mail/mail.worker';
import { Html5Worker } from '../src/jam/games.service';
import type { Mail } from '../src/mail/transport';

export const PASSWORD = 'mavi kapı uzun yol';
export const ORIGIN = 'http://localhost:5173';
let n = 0;
export const unique = (p = 'kisi') => `${p}${process.pid}x${++n}`;

export interface Reply { status: number; body: any; headers: Headers }
/** Tarayıcı gibi davranır: çerezi saklar, CSRF anahtarını ekler. */
export class Client {
  cookie = '';
  csrf = '';
  constructor(private readonly base: string) {}
  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
    const res = await fetch(this.base + path, {
      method, headers: { origin: ORIGIN, 'content-type': 'application/json', ...(this.cookie && { cookie: this.cookie }), ...(this.csrf && { 'x-csrf-token': this.csrf }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie()[0];
    if (set) this.cookie = set.split(';')[0];
    const text = await res.text();
    return { status: res.status, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text || null, headers: res.headers };
  }
  async upload(method: string, path: string, field: string, file: { data: Buffer; name: string; type?: string } | null, data?: unknown): Promise<Reply> {
    const form = new FormData();
    if (data !== undefined) form.append('data', JSON.stringify(data));
    if (file) form.append(field, new Blob([new Uint8Array(file.data)], { type: file.type ?? 'application/pdf' }), file.name);
    const res = await fetch(this.base + path, { method, headers: { origin: ORIGIN, cookie: this.cookie, 'x-csrf-token': this.csrf }, body: form });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
  }
  raw(path: string) { return fetch(this.base + path, { headers: { cookie: this.cookie } }); }
  get(path: string) { return this.send('GET', path); }
  post(path: string, body?: unknown) { return this.send('POST', path, body); }
  async refreshCsrf() { this.csrf = (await this.get('/api/auth/me')).body.user?.csrfToken ?? ''; }
  async login(email: string, password = PASSWORD) {
    const r = await this.post('/api/auth/login', { email, password });
    if (r.status === 204) await this.refreshCsrf();
    return r;
  }
}

export interface TestApp { app: NestExpressApplication; db: Database; base: string; mails: Mail[]; mail: { fail: boolean }; sendMail(): Promise<void>; expireInvitations(): Promise<number>; closeSessions(): Promise<number>; publish(): Promise<number>; remind(): Promise<number>; issueCertificates(): Promise<number>; retain(): ReturnType<PrivacyService['applyRetention']>; extractGames(): Promise<number>; client(): Client; user(o?: { roles?: [Role, string | null][]; email?: string }): Promise<{ id: string; email: string; client: Client }>; event(o?: Record<string, unknown>): Promise<string>; close(): Promise<void> }

export async function startApp(env: Record<string, string> = {}): Promise<TestApp> {
  const mails: Mail[] = [];
  const mail = { fail: false };
  const config = readConfig({ ...process.env, APP_URL: ORIGIN, APP_SECRET: 't'.repeat(40), SMTP_URL: '', RATE_LIMIT_PER_MINUTE: '100000', ...env });
  const app = await createApp(config, { send: async (m) => { if (mail.fail) throw new Error('SMTP kapalı'); mails.push(m); } });
  await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  const db = app.get<Database>(DATABASE);
  const worker = app.get(MailWorker, { strict: false });
  const passwordHash = await hashPassword(PASSWORD);
  const t: TestApp = {
    app, db, base, mails, mail,
    sendMail: async () => { while (await worker.tick()); },
    extractGames: () => app.get(Html5Worker, { strict: false }).tick(),
    publish: () => app.get(AnnouncementWorker, { strict: false }).tick(),
    remind: () => app.get(ReminderWorker, { strict: false }).tick(),
    retain: () => app.get(PrivacyService, { strict: false }).applyRetention(),
    issueCertificates: () => app.get(CertificateWorker, { strict: false }).tick(),
    closeSessions: () => app.get(AttendanceWorker, { strict: false }).tick(),
    expireInvitations: () => app.get(InvitationWorker, { strict: false }).tick(),
    client: () => new Client(base),
    async user(o = {}) {
      const email = o.email ?? `${unique()}@example.com`;
      const { id } = await db.insertInto('users').values({ email, full_name: 'Test Kişisi', password_hash: passwordHash, status: 'active' }).returning('id').executeTakeFirstOrThrow();
      for (const [role, eventId] of o.roles ?? []) await db.insertInto('role_assignments').values({ user_id: id, role, event_id: eventId }).execute();
      // Oturum doğrudan açılır; giriş sınırı testleri birbirini etkilemez.
      const client = new Client(base);
      const { newToken, sha256 } = await import('../src/common/crypto');
      const token = newToken();
      await db.insertInto('sessions').values({ user_id: id, token_hash: sha256(token), expires_at: new Date(Date.now() + 3600_000) }).execute();
      client.cookie = `session=${token}`;
      await client.refreshCsrf();
      return { id, email, client };
    },
    async event(o = {}) {
      const { id } = await db.insertInto('events').values({ slug: unique('etkinlik'), name: 'Test Etkinliği', year: 2027, ...o }).returning('id').executeTakeFirstOrThrow();
      await db.insertInto('event_themes').values({ event_id: id }).execute();
      return id;
    },
    close: () => app.close(),
  };
  return t;
}
export const tokenFrom = (m: Mail) => m.text.match(/#([\w-]+)/)![1];
