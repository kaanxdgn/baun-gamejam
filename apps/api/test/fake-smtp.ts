import { createServer, type Socket } from 'node:net';

export type SmtpMode = 'kabul' | 'alici-yok' | 'gecici' | 'kota' | 'kopar' | 'yanlis-sifre';
export interface FakeSmtp { port: number; mode: SmtpMode; logins: number; mails: { to: string; from: string; body: string }[]; close(): Promise<void> }

/** Yalnızca bu bilgisayarda dinleyen sahte posta sunucusu. Gmail'in verdiği yanıtları taklit eder, hiçbir yere e-posta göndermez. */
export async function fakeSmtp(host = '127.0.0.1'): Promise<FakeSmtp> {
  const open = new Set<Socket>();
  const server = createServer((s) => {
    open.add(s); s.on('close', () => open.delete(s)); s.on('error', () => {});
    let data = false, body = '', to = '', from = '', rest = '';
    const say = (t: string) => void s.write(t + '\r\n');
    say('220 deneme ESMTP');
    s.on('data', (b) => {
      const lines = (rest + b.toString()).split('\r\n'); rest = lines.pop()!;
      for (const l of lines) {
        if (data) {
          if (l !== '.') { body += l + '\n'; continue; }
          data = false; f.mails.push({ to, from, body }); say('250 2.0.0 OK'); continue;
        }
        if (/^EHLO/i.test(l)) say('250-deneme\r\n250 AUTH PLAIN LOGIN');
        else if (/^STARTTLS/i.test(l)) say('502 5.5.1 Command not implemented');
        else if (/^AUTH/i.test(l)) { f.logins++; say(f.mode === 'yanlis-sifre' ? '535 5.7.8 Username and Password not accepted' : '235 2.7.0 Accepted'); }
        else if (/^MAIL FROM/i.test(l)) { from = l.match(/<(.*?)>/)![1]; say(f.mode === 'gecici' ? '451 4.3.0 Temporary problem, try again later' : f.mode === 'kota' ? '550 5.4.5 Daily user sending limit exceeded' : '250 OK'); }
        else if (/^RCPT TO/i.test(l)) { to = l.match(/<(.*?)>/)![1]; say(f.mode === 'alici-yok' ? '550 5.1.1 The email account that you tried to reach does not exist' : '250 OK'); }
        else if (/^DATA/i.test(l)) { if (f.mode === 'kopar') { s.destroy(); return; } data = true; body = ''; say('354 Go ahead'); }
        else if (/^QUIT/i.test(l)) { say('221 Bye'); s.end(); } else say('250 OK');
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, host, r));
  const f: FakeSmtp = { port: (server.address() as { port: number }).port, mode: 'kabul', logins: 0, mails: [], close: () => { for (const s of open) s.destroy(); return new Promise((r) => { server.close(() => r()); }); } };
  return f;
}
/** nodemailer uzun satırları böler ve Türkçe harfleri kodlar; bağlantı ve metin çözülerek okunur. */
export function mailText(body: string) {
  const [head, ...parts] = body.split('\n\n'), raw = parts.join('\n\n');
  if (/base64/i.test(head)) return Buffer.from(raw, 'base64').toString('utf8');
  if (!/quoted-printable/i.test(head)) return raw;
  return Buffer.from(raw.replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString('utf8');
}
