import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { createMailTransport } from '../src/mail/transport';
import { readConfig } from '../src/config';
import { appPassword, explain, setEnv, smtpUrl } from '../src/tools/mail-setup';

test('Gmail ayarı: uygulama şifresi denetlenir, .env dosyasında yalnızca iki satır değişir', () => {
  assert.equal(appPassword('abcd efgh ijkl mnop'), 'abcdefghijklmnop');
  assert.throws(() => appPassword('NormalSifrem123!'), /uygulama şifresi/);
  const url = new URL(smtpUrl('ali+kamp@gmail.com', 'abcdefghijklmnop'));
  assert.deepEqual([decodeURIComponent(url.username), url.host], ['ali+kamp@gmail.com', 'smtp.gmail.com:587']);
  const before = '# not\nAPP_SECRET=x\nSMTP_URL=\nSEED_PASSWORD=y z\n', after = setEnv(before, { SMTP_URL: 'smtp://a', MAIL_FROM: 'B <c@d.com>' });
  assert.equal(after, '# not\nAPP_SECRET=x\nSMTP_URL="smtp://a"\nSEED_PASSWORD=y z\nMAIL_FROM="B <c@d.com>"\n');
  assert.match(explain({ code: 'EAUTH' }), /uygulama şifresi/); assert.match(explain({ code: 'ETIMEDOUT' }), /587/);
});

test('SMTP ayarlıyken e-posta gerçekten sunucuya gider, örnek adreslere gitmez', async () => {
  const got: string[] = [];
  const server = createServer((s) => {
    let data = false; s.write('220 deneme\r\n');
    s.on('data', (b) => { for (const l of b.toString().split('\r\n').filter(Boolean)) { got.push(l); if (data) { if (l === '.') { data = false; s.write('250 tamam\r\n'); } } else if (/^EHLO/.test(l)) s.write('250-deneme\r\n250 AUTH PLAIN\r\n'); else if (/^AUTH/.test(l)) s.write('235 tamam\r\n'); else if (l === 'DATA') { data = true; s.write('354 yaz\r\n'); } else if (l === 'QUIT') s.end('221 hoşça kal\r\n'); else s.write('250 tamam\r\n'); } });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as { port: number };
  try {
    const mail = createMailTransport(readConfig({ NODE_ENV: 'development', DATABASE_URL: 'x', APP_URL: 'http://localhost', APP_SECRET: 's'.repeat(40), SMTP_URL: smtpUrl('ali@gmail.com', 'abcdefghijklmnop', '127.0.0.1', port), MAIL_FROM: 'BAUN Game Jam <ali@gmail.com>' }));
    await mail.send({ to: 'ogrenci@ogr.balikesir.edu.tr', subject: 'Deneme', text: 'Merhaba' });
    await mail.send({ to: 'kampci1@ogrenci.example.com', subject: 'Deneme', text: 'Merhaba' });
    assert.deepEqual(got.filter((l) => l.startsWith('RCPT')), ['RCPT TO:<ogrenci@ogr.balikesir.edu.tr>']);
    assert.ok(got.includes('From: BAUN Game Jam <ali@gmail.com>'));
  } finally { server.close(); }
});
