import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ROLES } from '@gj/shared';
import { allows, type Auth } from '../src/common/access';
import { listRoutes } from '../src/tools/routes';
import { startApp, type TestApp } from './helpers';

let t: TestApp;
before(async () => { t = await startApp(); });
after(() => t.close());

test('her uç noktanın bir erişim kuralı vardır', () => {
  const missing = listRoutes().filter((r) => !r.rule).map((r) => `${r.method} ${r.path}`);
  assert.deepEqual(missing, []);
  assert.ok(listRoutes().length > 25);
});

test('uygulamadaki bütün uç noktalar listede yer alır', () => {
  const router = t.app.getHttpAdapter().getInstance().router;
  const real = router.stack.flatMap((l: any) => (l.route ? l.route.stack.map((s: any) => `${s.method.toUpperCase()} ${l.route.path}`) : []));
  assert.deepEqual([...new Set(real)].sort(), listRoutes().map((r) => `${r.method} ${r.path}`).sort());
});

test('kuralı olmayan uç nokta kapalıdır', () => {
  const admin: Auth = { sessionId: '', userId: '', fullName: '', mustChangePassword: false, roles: [{ role: 'system_admin', eventId: null }] };
  assert.equal(allows(undefined, admin), false);
});

/** Bütün uç noktalar x bütün roller: yetkisi olmayan 401/403 almalı, olan almamalı. */
test('yetki matrisi gerçek isteklerle doğrulanır', async () => {
  const eventId = await t.event();
  const otherEvent = await t.event();
  const missing = '00000000-0000-4000-8000-000000000000';
  const routes = listRoutes().filter((r) => !r.path.startsWith('/api/auth') && r.path !== '/api/health');
  const url = (p: string) => p.replace(':eventId', eventId).replace(/:\w+/g, missing);
  let checked = 0;

  for (const r of routes) {
    if (r.rule!.kind === 'public') continue;
    assert.equal((await t.client().send(r.method, url(r.path))).status, 401, `ziyaretçi ${r.method} ${r.path}`);
  }
  const people = [
    ...await Promise.all(ROLES.map(async (role) => ({ name: role as string, auth: [{ role, eventId: role === 'system_admin' ? null : eventId }], u: await t.user({ roles: [[role, role === 'system_admin' ? null : eventId]] }) }))),
    { name: 'başka etkinliğin organizatörü', auth: [{ role: 'organizer' as const, eventId: otherEvent }], u: await t.user({ roles: [['organizer', otherEvent]] }) },
  ];
  for (const p of people) for (const r of routes) {
    const expected = allows(r.rule, { sessionId: '', userId: '', fullName: '', mustChangePassword: false, roles: p.auth }, eventId);
    const res = await p.u.client.send(r.method, url(r.path), r.method === 'GET' ? undefined : {});
    const label = `${p.name} ${r.method} ${r.path} -> ${res.status}`;
    if (expected) assert.notEqual(res.status, 401, label); else assert.equal(res.status, 403, label);
    if (expected && r.rule!.kind !== 'public') assert.notEqual(res.status, 403, label);
    assert.ok(res.status < 500, label);
    checked++;
  }
  assert.ok(checked > 150);
});

test('var olmayan etkinlik ile yetkisiz etkinlik aynı yanıtı verir', async () => {
  const u = await t.user();
  const a = await u.client.get(`/api/events/${await t.event()}`);
  const b = await u.client.get('/api/events/00000000-0000-4000-8000-000000000000');
  assert.deepEqual([a.status, a.body.error.message], [b.status, b.body.error.message]);
});
